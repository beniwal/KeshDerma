'use server'
import { redirect } from 'next/navigation'
import { updateTag } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { SITE_URL } from '@/config/site'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'
import { cleanFaqs, excerptFromText, isReservedSlug, isValidSlug } from '@/lib/blog/content'
import { renderPost } from '@/lib/blog/render'
import { parseTags, resolvePublishState, type EditorStatus } from '@/lib/blog/publishing'
import type { Json } from '@/lib/supabase/database.types'

const optionalUuid = z.union([z.uuid(), z.literal('')])

const postSchema = z.object({
  id: optionalUuid,
  locale: z.enum(['en', 'hi']),
  title: z.string().min(3, 'Add a title (at least 3 characters).').max(200),
  slug: z
    .string()
    .max(120)
    .refine(isValidSlug, 'Use lowercase letters, numbers and single hyphens, e.g. hair-fall-in-monsoon.')
    .refine((s) => !isReservedSlug(s), 'This address is reserved. Choose another slug.'),
  excerpt: z.string().max(300, 'Keep the excerpt under 300 characters.'),
  cover_image: z.union([z.url(), z.literal('')]),
  cover_alt: z.string().max(300),
  content: z.string().max(900_000, 'The article is too long to save in one go.'),
  categories: z.array(z.uuid()).max(6),
  tags: z.string().max(1000),
  author_id: optionalUuid,
  reviewed_by: optionalUuid,
  reviewed_at: z.union([z.iso.date(), z.literal('')]),
  faqs: z.string().max(60_000),
  seo_title: z.string().max(90, 'Keep the SEO title under 90 characters.'),
  seo_description: z.string().max(220, 'Keep the meta description under 220 characters.'),
  status: z.enum(['draft', 'scheduled', 'published', 'archived']),
  published_at: z.string().max(40),
})

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function invalidate(...slugs: (string | null | undefined)[]) {
  updateTag(TAGS.blog)
  for (const s of new Set(slugs.filter(Boolean) as string[])) updateTag(TAGS.blogPost(s))
}

/** Create or update a post. HTML, plain text, TOC and reading time are computed here from the editor JSON. */
export async function savePost(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const parsed = postSchema.safeParse({
    id: str(fd, 'id'),
    locale: str(fd, 'locale'),
    title: str(fd, 'title'),
    slug: str(fd, 'slug'),
    excerpt: str(fd, 'excerpt'),
    cover_image: str(fd, 'cover_image'),
    cover_alt: str(fd, 'cover_alt'),
    content: str(fd, 'content'),
    categories: fd.getAll('categories').map(String),
    tags: str(fd, 'tags'),
    author_id: str(fd, 'author_id'),
    reviewed_by: str(fd, 'reviewed_by'),
    reviewed_at: str(fd, 'reviewed_at'),
    faqs: str(fd, 'faqs'),
    seo_title: str(fd, 'seo_title'),
    seo_description: str(fd, 'seo_description'),
    status: str(fd, 'status'),
    published_at: str(fd, 'published_at'),
  })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? '_')] ??= issue.message
    return failure('Please correct the highlighted fields.', fieldErrors)
  }
  const v = parsed.data
  const db = serviceDb()

  const { data: existing } = v.id
    ? await db.from('blog_posts').select('id, slug, status, published_at, translation_group, cover_image').eq('id', v.id).maybeSingle()
    : { data: null }
  if (v.id && !existing) return failure('This post no longer exists.')

  // Slug must be unique per language (the database enforces it too; this gives a friendly message).
  const { data: clash } = await db.from('blog_posts').select('id').eq('slug', v.slug).eq('locale', v.locale).neq('id', v.id || '00000000-0000-0000-0000-000000000000').maybeSingle()
  if (clash) return failure('Please correct the highlighted fields.', { slug: 'Another post in this language already uses this slug.' })

  // Translations share one slug: renaming must not collide with a sibling's language either.
  let siblings: { id: string; locale: string }[] = []
  if (existing && existing.slug !== v.slug) {
    const { data } = await db.from('blog_posts').select('id, locale').eq('translation_group', existing.translation_group).neq('id', existing.id)
    siblings = data ?? []
    for (const s of siblings) {
      const { data: c } = await db.from('blog_posts').select('id').eq('slug', v.slug).eq('locale', s.locale).neq('id', s.id).maybeSingle()
      if (c) return failure('Please correct the highlighted fields.', { slug: `The ${s.locale === 'hi' ? 'Hindi' : 'English'} version cannot use this slug: it is taken.` })
    }
  }

  const publish = resolvePublishState({
    status: v.status as EditorStatus,
    publishedAtLocal: v.published_at,
    existingPublishedAt: existing?.published_at ?? null,
    now: new Date(),
  })
  if (!publish.ok) return failure('Please correct the highlighted fields.', { [publish.field]: publish.error })

  const rendered = renderPost(parseJson(v.content), { locale: v.locale, siteOrigin: SITE_URL })
  if (publish.status !== 'draft' && rendered.text.trim().length < 40) {
    return failure('Please correct the highlighted fields.', { content: 'Write the article before publishing it.' })
  }
  const faqs = cleanFaqs(parseJson(v.faqs))

  const row = {
    slug: v.slug,
    locale: v.locale,
    title: v.title,
    excerpt: v.excerpt || excerptFromText(rendered.text) || null,
    cover_image: v.cover_image || null,
    cover_alt: v.cover_alt || null,
    content: rendered.content as unknown as Json,
    content_html: rendered.html,
    content_text: rendered.text,
    // jsonb NOT NULL columns: always an array.
    toc: (rendered.toc ?? []) as unknown as NonNullable<Json>,
    faqs: (faqs ?? []) as unknown as NonNullable<Json>,
    reading_minutes: rendered.readingMinutes,
    author_id: v.author_id || null,
    reviewed_by: v.reviewed_by || null,
    reviewed_at: v.reviewed_at || null,
    status: publish.status,
    published_at: publish.publishedAt,
    seo_title: v.seo_title || null,
    seo_description: v.seo_description || null,
    tags: parseTags(v.tags),
  }

  let id = v.id
  if (existing) {
    const { error } = await db.from('blog_posts').update(row).eq('id', existing.id)
    if (error) return failure(`Could not save: ${error.message}`)
    if (siblings.length) await db.from('blog_posts').update({ slug: v.slug }).in('id', siblings.map((s) => s.id))
  } else {
    const { data, error } = await db.from('blog_posts').insert({ ...row, created_by: user.id }).select('id').single()
    if (error) return failure(`Could not save: ${error.message}`)
    id = data.id
  }

  await db.from('blog_post_categories').delete().eq('post_id', id)
  if (v.categories.length) {
    const { error } = await db.from('blog_post_categories').insert(v.categories.map((category_id) => ({ post_id: id, category_id })))
    if (error) return failure(`Saved, but the categories could not be updated: ${error.message}`)
  }

  const summary = { slug: row.slug, locale: row.locale, status: row.status, published_at: row.published_at, title: row.title }
  await audit(user, existing ? 'blog.update' : 'blog.create', 'blog_post', id, {
    before: existing ? { slug: existing.slug, status: existing.status, published_at: existing.published_at } : undefined,
    after: summary,
  })
  if (row.status === 'published' && existing?.status !== 'published') await audit(user, 'blog.publish', 'blog_post', id, { after: summary })
  if (row.status === 'scheduled' && existing?.status !== 'scheduled') await audit(user, 'blog.schedule', 'blog_post', id, { after: summary })

  invalidate(row.slug, existing?.slug)
  if (!existing) redirect(`/admin/content/blog/${id}?created=1`)
  const label = row.status === 'published' ? 'Saved and published.' : row.status === 'scheduled' ? 'Saved. It will be published at the scheduled time.' : 'Saved.'
  return success(label)
}

export async function deletePost(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const db = serviceDb()
  const { data: before } = await db.from('blog_posts').select('slug, locale, title, status').eq('id', id).maybeSingle()
  if (before) {
    const { error } = await db.from('blog_posts').delete().eq('id', id)
    if (error) throw new Error(error.message)
    await audit(user, 'blog.delete', 'blog_post', id, { before })
    invalidate(before.slug)
  }
  redirect('/admin/content/blog?deleted=1')
}

/** Copy an English post into a Hindi draft in the same translation group (or open the existing one). */
export async function createHindiVersion(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const db = serviceDb()
  const { data: src } = await db.from('blog_posts').select('*, blog_post_categories(category_id)').eq('id', id).maybeSingle()
  if (!src) redirect('/admin/content/blog')
  const { data: existing } = await db.from('blog_posts').select('id').eq('translation_group', src.translation_group).eq('locale', 'hi').maybeSingle()
  if (existing) redirect(`/admin/content/blog/${existing.id}`)

  const { data: copy, error } = await db
    .from('blog_posts')
    .insert({
      slug: src.slug,
      locale: 'hi',
      translation_group: src.translation_group,
      title: src.title,
      excerpt: src.excerpt,
      cover_image: src.cover_image,
      cover_alt: src.cover_alt,
      content: src.content,
      content_html: src.content_html,
      content_text: src.content_text,
      toc: src.toc,
      faqs: src.faqs,
      reading_minutes: src.reading_minutes,
      author_id: src.author_id,
      reviewed_by: src.reviewed_by,
      reviewed_at: null,
      status: 'draft',
      published_at: null,
      seo_title: src.seo_title,
      seo_description: src.seo_description,
      tags: src.tags,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  const cats = (src as unknown as { blog_post_categories: { category_id: string }[] }).blog_post_categories ?? []
  if (cats.length) await db.from('blog_post_categories').insert(cats.map((c) => ({ post_id: copy.id, category_id: c.category_id })))
  await audit(user, 'blog.translate', 'blog_post', copy.id, { after: { from: id, locale: 'hi', slug: src.slug } })
  redirect(`/admin/content/blog/${copy.id}?created=1`)
}

// ----------------------------------------------------------------------------- categories

const categorySchema = z.object({
  id: optionalUuid,
  slug: z.string().refine(isValidSlug, 'Use lowercase letters, numbers and single hyphens.'),
  name_en: z.string().min(2, 'Add the English name.').max(60),
  name_hi: z.string().max(60),
  description_en: z.string().max(300),
  description_hi: z.string().max(300),
  brand: z.enum(['kesh', 'derma', 'both']),
  sort: z.coerce.number().int().min(0).max(999),
})

export async function saveCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const parsed = categorySchema.safeParse({
    id: str(fd, 'id'),
    slug: str(fd, 'slug'),
    name_en: str(fd, 'name_en'),
    name_hi: str(fd, 'name_hi'),
    description_en: str(fd, 'description_en'),
    description_hi: str(fd, 'description_hi'),
    brand: str(fd, 'brand'),
    sort: str(fd, 'sort') || '0',
  })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? '_')] ??= issue.message
    return failure('Please correct the highlighted fields.', fieldErrors)
  }
  const v = parsed.data
  const db = serviceDb()
  const { data: clash } = await db.from('blog_categories').select('id').eq('slug', v.slug).neq('id', v.id || '00000000-0000-0000-0000-000000000000').maybeSingle()
  if (clash) return failure('Please correct the highlighted fields.', { slug: 'Another category already uses this slug.' })
  const row = {
    slug: v.slug,
    name: { en: v.name_en, ...(v.name_hi ? { hi: v.name_hi } : {}) },
    description: v.description_en ? { en: v.description_en, ...(v.description_hi ? { hi: v.description_hi } : {}) } : null,
    brand: v.brand,
    sort: v.sort,
  }
  const { data, error } = v.id
    ? await db.from('blog_categories').update(row).eq('id', v.id).select('id').single()
    : await db.from('blog_categories').insert(row).select('id').single()
  if (error) return failure(`Could not save: ${error.message}`)
  await audit(user, v.id ? 'blog_category.update' : 'blog_category.create', 'blog_category', data.id, { after: row })
  updateTag(TAGS.blogCategories)
  updateTag(TAGS.blog)
  return success(v.id ? 'Category saved.' : 'Category added.')
}

export async function deleteCategory(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const db = serviceDb()
  const { data: before } = await db.from('blog_categories').select('slug, name').eq('id', id).maybeSingle()
  if (before) {
    const { error } = await db.from('blog_categories').delete().eq('id', id)
    if (error) throw new Error(error.message)
    await audit(user, 'blog_category.delete', 'blog_category', id, { before })
    updateTag(TAGS.blogCategories)
    updateTag(TAGS.blog)
  }
  redirect('/admin/content/blog/categories?deleted=1')
}
