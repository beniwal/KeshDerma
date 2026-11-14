'use server'
import { revalidatePath, updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { can, requireRole, type StaffUser } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { failure, success, str, zodFailure, type ActionState } from '@/lib/admin/action-state'
import type { Json } from '@/lib/supabase/database.types'
import { pageFieldsSchema, parseBody, parseSlugList } from '@/components/content/schema'

const LIST = '/admin/content/pages'
const idSchema = z.uuid()

/** Invalidate the public caches for a page (list + the page itself, and an old slug after a rename). */
function refresh(type: string, ...slugs: string[]) {
  updateTag(TAGS.contentPages)
  for (const slug of new Set(slugs)) updateTag(TAGS.contentPage(type, slug))
  revalidatePath(LIST)
}

/** Only a doctor (or the owner, on the primary doctor's behalf) can sign off medical content. */
function canReview(user: StaffUser) {
  return can(user, 'contentReview')
}

async function reviewerDoctorId(user: StaffUser): Promise<string | null> {
  if (user.doctorId) return user.doctorId
  const { data } = await serviceDb().from('doctors').select('id').eq('active', true).order('sort').limit(1).maybeSingle()
  return data?.id ?? null
}

function readFields(fd: FormData) {
  return pageFieldsSchema.safeParse({
    type: str(fd, 'type'),
    slug: str(fd, 'slug').toLowerCase(),
    locale: str(fd, 'locale'),
    brand: str(fd, 'brand'),
    title: str(fd, 'title'),
    headline: str(fd, 'headline'),
    summary: str(fd, 'summary'),
    icon: str(fd, 'icon'),
    hero_image: str(fd, 'hero_image'),
    related_slugs: parseSlugList(str(fd, 'related_slugs'), str(fd, 'slug').toLowerCase()),
    seo_title: str(fd, 'seo_title'),
    seo_description: str(fd, 'seo_description'),
    sort: str(fd, 'sort') || '0',
  })
}

function readBody(fd: FormData) {
  let raw: unknown = {}
  try {
    raw = JSON.parse(str(fd, 'body') || '{}')
  } catch {
    return { error: failure('The page content could not be read. Reload the page and try again.') }
  }
  const parsed = parseBody(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ ...i, path: ['body', ...i.path] }))
    return { error: zodFailure(new z.ZodError(issues), 'Some content fields need attention (listed below).') }
  }
  return { body: parsed.data }
}

const CONTENT_KEYS = ['title', 'headline', 'summary', 'body', 'seo_title', 'seo_description'] as const

/** Create or update a page. Saving medical copy as a non-doctor puts the page back into review. */
export async function savePage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const fields = readFields(fd)
  if (!fields.success) return zodFailure(fields.error)
  const { body, error } = readBody(fd)
  if (error) return error
  const db = serviceDb()
  const id = str(fd, 'id')

  if (!id) {
    // A new page joins the translation group of an existing page with the same type and slug.
    const { data: sibling } = await db
      .from('content_pages')
      .select('translation_group')
      .eq('type', fields.data.type)
      .eq('slug', fields.data.slug)
      .limit(1)
      .maybeSingle()
    const { data: created, error: insertError } = await db
      .from('content_pages')
      .insert({
        ...fields.data,
        body: body as NonNullable<Json>,
        status: 'draft',
        needs_review: true,
        ...(sibling ? { translation_group: sibling.translation_group } : {}),
      })
      .select('id')
      .single()
    if (insertError) return dbFailure(insertError)
    await audit(user, 'content_page.create', 'content_page', created.id, { after: { ...fields.data, body } })
    refresh(fields.data.type, fields.data.slug)
    redirect(`${LIST}/${created.id}?saved=created`)
  }

  if (!idSchema.safeParse(id).success) return failure('Unknown page.')
  const { data: before } = await db.from('content_pages').select('*').eq('id', id).maybeSingle()
  if (!before) return failure('This page no longer exists.')

  // Type and language are fixed once a page exists (they decide its URL and translation pair).
  const next = { ...fields.data, type: before.type, locale: before.locale, body: body as NonNullable<Json> }
  const changed = CONTENT_KEYS.some((k) => JSON.stringify(next[k] ?? null) !== JSON.stringify(before[k] ?? null))
  const needsReview = changed && user.role !== 'doctor' ? true : before.needs_review
  const slugChanged = next.slug !== before.slug

  if (slugChanged) {
    // The slug is shared by every language version; rename them together.
    const { data: clash } = await db
      .from('content_pages')
      .select('id')
      .eq('type', before.type)
      .eq('slug', next.slug)
      .neq('translation_group', before.translation_group)
      .limit(1)
    if (clash?.length) return failure('Another page already uses this slug.', { slug: 'Choose a different slug.' })
  }

  const { error: updateError } = await db
    .from('content_pages')
    .update({ ...next, needs_review: needsReview, ...(needsReview && !before.needs_review ? { reviewed_at: null, reviewed_by: null } : {}) })
    .eq('id', id)
  if (updateError) return dbFailure(updateError)
  if (slugChanged) {
    const { error: renameError } = await db
      .from('content_pages')
      .update({ slug: next.slug })
      .eq('translation_group', before.translation_group)
      .eq('type', before.type)
      .neq('id', id)
    if (renameError) return dbFailure(renameError)
  }

  await audit(user, 'content_page.update', 'content_page', id, {
    before: pick(before),
    after: pick({ ...next, needs_review: needsReview }),
  })
  refresh(before.type, before.slug, next.slug)
  const reviewNote = needsReview && !before.needs_review ? ' Medical content changed, so the page is back in the doctor’s review queue.' : ''
  return success(`Saved. The public page updates immediately.${reviewNote}`)
}

/** Publish or unpublish one language version. */
export async function setPublished(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const id = idSchema.safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown page.')
  const publish = str(fd, 'publish') === '1'
  const db = serviceDb()
  const { data: before } = await db.from('content_pages').select('id, type, slug, locale, status, title').eq('id', id.data).maybeSingle()
  if (!before) return failure('This page no longer exists.')
  const status = publish ? 'published' : 'draft'
  const { error } = await db.from('content_pages').update({ status }).eq('id', id.data)
  if (error) return dbFailure(error)
  await audit(user, publish ? 'content_page.publish' : 'content_page.unpublish', 'content_page', id.data, {
    before: { status: before.status },
    after: { status },
  })
  refresh(before.type, before.slug)
  return success(publish ? 'Published. The page is live on the website.' : 'Unpublished. The page is hidden from the website.')
}

/** Doctor sign-off: records who reviewed the medical content and when. */
export async function markReviewed(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  if (!canReview(user)) return failure('Only a doctor can mark medical content as reviewed.')
  const id = idSchema.safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown page.')
  const reviewed = str(fd, 'reviewed') !== '0'
  const db = serviceDb()
  const { data: before } = await db.from('content_pages').select('type, slug, needs_review, reviewed_by, reviewed_at').eq('id', id.data).maybeSingle()
  if (!before) return failure('This page no longer exists.')
  let after: { needs_review: boolean; reviewed_by?: string | null; reviewed_at?: string | null }
  if (reviewed) {
    const doctorId = await reviewerDoctorId(user)
    if (!doctorId) return failure('No doctor profile is set up to record the review.')
    after = { needs_review: false, reviewed_by: doctorId, reviewed_at: new Date().toISOString() }
  } else {
    after = { needs_review: true }
  }
  const { error } = await db.from('content_pages').update(after).eq('id', id.data)
  if (error) return dbFailure(error)
  await audit(user, reviewed ? 'content_page.review' : 'content_page.review_requested', 'content_page', id.data, { before, after })
  refresh(before.type, before.slug)
  return success(reviewed ? 'Marked as reviewed by the doctor.' : 'Sent back to the doctor’s review queue.')
}

/** Copy the English page into a new Hindi draft in the same translation group, ready to translate. */
export async function createHindiVersion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const id = idSchema.safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown page.')
  const db = serviceDb()
  const { data: en } = await db.from('content_pages').select('*').eq('id', id.data).maybeSingle()
  if (!en) return failure('This page no longer exists.')
  if (en.locale !== 'en') return failure('Start from the English version.')
  const { data: existing } = await db.from('content_pages').select('id').eq('type', en.type).eq('slug', en.slug).eq('locale', 'hi').maybeSingle()
  if (existing) redirect(`${LIST}/${existing.id}`)
  const { data: created, error } = await db
    .from('content_pages')
    .insert({
      type: en.type,
      slug: en.slug,
      locale: 'hi',
      translation_group: en.translation_group,
      brand: en.brand,
      title: en.title,
      headline: en.headline,
      summary: en.summary,
      body: en.body,
      icon: en.icon,
      hero_image: en.hero_image,
      related_slugs: en.related_slugs,
      seo_title: en.seo_title,
      seo_description: en.seo_description,
      sort: en.sort,
      status: 'draft',
      needs_review: true,
    })
    .select('id')
    .single()
  if (error) return dbFailure(error)
  await audit(user, 'content_page.translate', 'content_page', created.id, { after: { from: en.id, locale: 'hi' } })
  revalidatePath(LIST)
  redirect(`${LIST}/${created.id}?saved=translation`)
}

/** Delete one language version. */
export async function deletePage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const id = idSchema.safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown page.')
  const db = serviceDb()
  const { data: before } = await db.from('content_pages').select('*').eq('id', id.data).maybeSingle()
  if (!before) redirect(LIST)
  const { error } = await db.from('content_pages').delete().eq('id', id.data)
  if (error) return dbFailure(error)
  await audit(user, 'content_page.delete', 'content_page', id.data, { before })
  refresh(before.type, before.slug)
  redirect(`${LIST}?deleted=1`)
}

// ----------------------------------------------------------------------------- helpers

function pick(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const k of ['slug', 'brand', 'title', 'headline', 'summary', 'icon', 'hero_image', 'related_slugs', 'seo_title', 'seo_description', 'sort', 'needs_review', 'body']) out[k] = row[k]
  return out
}

function dbFailure(error: { code?: string; message: string }): ActionState {
  if (error.code === '23505') return failure('A page with this slug already exists in this language.', { slug: 'Already used for this page type and language.' })
  if (error.code === '23514') return failure('One of the values is not allowed. Check the slug and language.')
  return failure(error.message)
}
