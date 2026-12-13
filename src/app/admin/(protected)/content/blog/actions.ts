'use server'
import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { updateTag } from 'next/cache'
import { and, eq, inArray, ne } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { can } from '@/lib/auth/staff-core'
import { db, blog_categories, blog_post_categories, blog_posts } from '@/lib/db'
import { isUniqueViolation } from '@/lib/db/errors'
import { affectedRows } from '@/lib/db/mysql'
import { withTx } from '@/lib/db/tx'
import { iso } from '@/lib/db/time'
import type { Json } from '@/lib/db/types'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { SITE_URL } from '@/config/site'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'
import { cleanFaqs, excerptFromText, isReservedSlug, isValidSlug } from '@/lib/blog/content'
import { renderPost } from '@/lib/blog/render'
import { parseTags, resolvePublishState, type EditorStatus } from '@/lib/blog/publishing'

const optionalUuid = z.union([z.uuid(), z.literal('')])
const NO_ID = '00000000-0000-0000-0000-000000000000'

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
  // Uploaded covers are site paths (/uploads/blog/...); older posts may hold a full URL.
  cover_image: z.union([z.url(), z.string().regex(/^\/uploads\/(?:[\w-]+\/)*[\w-]+\.\w+$/), z.literal('')]),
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
  seo_keywords: z.string().max(500, 'Keep the keywords under 500 characters.'),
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
    seo_keywords: str(fd, 'seo_keywords'),
    status: str(fd, 'status'),
    published_at: str(fd, 'published_at'),
  })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? '_')] ??= issue.message
    return failure('Please correct the highlighted fields.', fieldErrors)
  }
  const v = parsed.data

  const existing = v.id
    ? ((
        await db
          .select({
          id: blog_posts.id,
          slug: blog_posts.slug,
          status: blog_posts.status,
          published_at: blog_posts.published_at,
          translation_group: blog_posts.translation_group,
          cover_image: blog_posts.cover_image,
          reviewed_by: blog_posts.reviewed_by,
          reviewed_at: blog_posts.reviewed_at,
          })
          .from(blog_posts)
          .where(eq(blog_posts.id, v.id))
      )[0] ?? null)
    : null
  if (v.id && !existing) return failure('This post no longer exists.')

  // Slug must be unique per language (the database enforces it too; this gives a friendly message).
  const slugTaken = { slug: 'Another post in this language already uses this slug.' }
  const [clash] = await db
    .select({ id: blog_posts.id })
    .from(blog_posts)
    .where(and(eq(blog_posts.slug, v.slug), eq(blog_posts.locale, v.locale), ne(blog_posts.id, v.id || NO_ID)))
    .limit(1)
  if (clash) return failure('Please correct the highlighted fields.', slugTaken)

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
    // JSON NOT NULL columns: always an array.
    toc: (rendered.toc ?? []) as unknown as NonNullable<Json>,
    faqs: (faqs ?? []) as unknown as NonNullable<Json>,
    reading_minutes: rendered.readingMinutes,
    author_id: v.author_id || null,
    // "Medically reviewed by Dr X" is shown publicly and in structured data: only someone who may
    // sign off medical content can set or change it. Others keep what the post already says.
    ...(can(user, 'contentReview')
      ? { reviewed_by: v.reviewed_by || null, reviewed_at: v.reviewed_at || null }
      : { reviewed_by: existing?.reviewed_by ?? null, reviewed_at: existing?.reviewed_at ?? null }),
    status: publish.status,
    // The editor's IST wall-clock input is converted to UTC above; store it in the canonical form.
    published_at: publish.publishedAt ? iso(publish.publishedAt) : null,
    seo_title: v.seo_title || null,
    seo_description: v.seo_description || null,
    seo_keywords: v.seo_keywords || null,
    tags: parseTags(v.tags),
  }

  // The post, its renamed translations and its categories are saved together or not at all.
  let saved: { id: string } | { error: ActionState }
  try {
    saved = await withTx(db, async (tx): Promise<{ id: string } | { error: ActionState }> => {
      let postId: string
      if (existing) {
        // Lock the post so a concurrent save or "Create Hindi version" of it waits for this one: the
        // sibling list below must not change before the rename is written.
        const [locked] = await tx
          .select({ slug: blog_posts.slug, translation_group: blog_posts.translation_group })
          .from(blog_posts)
          .where(eq(blog_posts.id, existing.id))
          .for('update')
        if (!locked) return { error: failure('This post no longer exists.') }
        // Translations share one slug: renaming must not collide with a sibling's language either.
        let siblings: { id: string; locale: 'en' | 'hi' }[] = []
        if (locked.slug !== v.slug) {
          siblings = await tx
            .select({ id: blog_posts.id, locale: blog_posts.locale })
            .from(blog_posts)
            .where(and(eq(blog_posts.translation_group, locked.translation_group), ne(blog_posts.id, existing.id)))
          for (const s of siblings) {
            const [c] = await tx
              .select({ id: blog_posts.id })
              .from(blog_posts)
              .where(and(eq(blog_posts.slug, v.slug), eq(blog_posts.locale, s.locale), ne(blog_posts.id, s.id)))
              .limit(1)
            if (c) return { error: failure('Please correct the highlighted fields.', { slug: `The ${s.locale === 'hi' ? 'Hindi' : 'English'} version cannot use this slug: it is taken.` }) }
          }
        }
        await tx.update(blog_posts).set(row).where(eq(blog_posts.id, existing.id))
        if (siblings.length) await tx.update(blog_posts).set({ slug: v.slug }).where(inArray(blog_posts.id, siblings.map((s) => s.id)))
        postId = existing.id
      } else {
        postId = randomUUID()
        await tx.insert(blog_posts).values({ ...row, id: postId, created_by: user.id })
      }
      await tx.delete(blog_post_categories).where(eq(blog_post_categories.post_id, postId))
      const categories = [...new Set(v.categories)]
      if (categories.length) await tx.insert(blog_post_categories).values(categories.map((category_id) => ({ post_id: postId, category_id })))
      return { id: postId }
    })
  } catch (e) {
    // Another save took the slug between the check above and this write.
    if (isUniqueViolation(e)) return failure('Please correct the highlighted fields.', slugTaken)
    throw e
  }
  if ('error' in saved) return saved.error
  const id = saved.id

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
  const [before] = await db
    .select({ slug: blog_posts.slug, locale: blog_posts.locale, title: blog_posts.title, status: blog_posts.status })
    .from(blog_posts)
    .where(eq(blog_posts.id, id))
  if (before) {
    await db.delete(blog_posts).where(eq(blog_posts.id, id))
    await audit(user, 'blog.delete', 'blog_post', id, { before })
    invalidate(before.slug)
  }
  redirect('/admin/content/blog?deleted=1')
}

/** Copy an English post into a Hindi draft in the same translation group (or open the existing one). */
export async function createHindiVersion(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const src = await db.query.blog_posts.findFirst({
    where: eq(blog_posts.id, id),
    with: { blog_post_categories: { columns: { category_id: true } } },
  })
  if (!src) redirect('/admin/content/blog')

  const copy = await withTx(db, async (tx): Promise<{ id: string; slug: string; created: boolean } | null> => {
    // Lock the English post: two clicks (or a save renaming it) run one after the other, so the
    // check below sees a Hindi version the other request has just created, and the copy takes the
    // slug as it is now.
    const [locked] = await tx.select({ slug: blog_posts.slug }).from(blog_posts).where(eq(blog_posts.id, src.id)).for('update')
    if (!locked) return null
    const [existing] = await tx
      .select({ id: blog_posts.id })
      .from(blog_posts)
      .where(and(eq(blog_posts.translation_group, src.translation_group), eq(blog_posts.locale, 'hi')))
      .limit(1)
    if (existing) return { id: existing.id, slug: locked.slug, created: false }

    const createdId = randomUUID()
    await tx
      .insert(blog_posts)
      .values({
        id: createdId,
        slug: locked.slug,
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
        seo_keywords: src.seo_keywords,
        tags: src.tags,
        created_by: user.id,
      })
    const cats = src.blog_post_categories
    if (cats.length) await tx.insert(blog_post_categories).values(cats.map((c) => ({ post_id: createdId, category_id: c.category_id })))
    return { id: createdId, slug: locked.slug, created: true }
  })
  if (!copy) redirect('/admin/content/blog')
  if (!copy.created) redirect(`/admin/content/blog/${copy.id}`)
  await audit(user, 'blog.translate', 'blog_post', copy.id, { after: { from: id, locale: 'hi', slug: copy.slug } })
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
  const slugTaken = { slug: 'Another category already uses this slug.' }
  const [clash] = await db
    .select({ id: blog_categories.id })
    .from(blog_categories)
    .where(and(eq(blog_categories.slug, v.slug), ne(blog_categories.id, v.id || NO_ID)))
  if (clash) return failure('Please correct the highlighted fields.', slugTaken)
  const row = {
    slug: v.slug,
    name: { en: v.name_en, ...(v.name_hi ? { hi: v.name_hi } : {}) },
    description: v.description_en ? { en: v.description_en, ...(v.description_hi ? { hi: v.description_hi } : {}) } : null,
    brand: v.brand,
    sort: v.sort,
  }
  let data: { id: string } | undefined
  try {
    if (v.id) {
      const n = affectedRows(await db.update(blog_categories).set(row).where(eq(blog_categories.id, v.id)))
      data = n ? { id: v.id } : undefined
    } else {
      const newId = randomUUID()
      await db.insert(blog_categories).values({ ...row, id: newId })
      data = { id: newId }
    }
  } catch (e) {
    // Another save took the slug between the check above and this write.
    if (isUniqueViolation(e)) return failure('Please correct the highlighted fields.', slugTaken)
    throw e
  }
  if (!data) return failure('Could not save: this category no longer exists.')
  await audit(user, v.id ? 'blog_category.update' : 'blog_category.create', 'blog_category', data.id, { after: row })
  updateTag(TAGS.blogCategories)
  updateTag(TAGS.blog)
  return success(v.id ? 'Category saved.' : 'Category added.')
}

export async function deleteCategory(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const [before] = await db.select({ slug: blog_categories.slug, name: blog_categories.name }).from(blog_categories).where(eq(blog_categories.id, id))
  if (before) {
    await db.delete(blog_categories).where(eq(blog_categories.id, id))
    await audit(user, 'blog_category.delete', 'blog_category', id, { before })
    updateTag(TAGS.blogCategories)
    updateTag(TAGS.blog)
  }
  redirect('/admin/content/blog/categories?deleted=1')
}
