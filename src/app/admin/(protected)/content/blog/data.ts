import 'server-only'
import { and, asc, eq, ne } from 'drizzle-orm'
import { db, blog_categories, blog_posts, content_pages, doctors } from '@/lib/db'
import type { Enums } from '@/lib/db/types'
import { tx, type I18nText } from '@/lib/i18n-text'
import { cleanFaqs, type Faq, type JSONNode } from '@/lib/blog/content'
import { utcToIstParts } from '@/lib/time'
import { pageTypeOrder } from '../pages/data'

export type PostStatus = Enums['content_status']
export const POST_STATUSES: PostStatus[] = ['draft', 'scheduled', 'published', 'archived']

export type AdminCategory = { id: string; slug: string; name: I18nText; description: I18nText | null; brand: 'kesh' | 'derma' | 'both'; sort: number }
export type DoctorOption = { id: string; name: string }
export type TopicOption = { slug: string; title: string; type: string }

/** Values the editor form starts from (new post or an existing one). */
export type EditorPost = {
  id: string | null
  locale: 'en' | 'hi'
  translationGroup: string | null
  title: string
  slug: string
  excerpt: string
  coverImage: string
  coverAlt: string
  content: JSONNode | null
  categoryIds: string[]
  tags: string[]
  authorId: string
  reviewedBy: string
  reviewedAt: string
  faqs: Faq[]
  seoTitle: string
  seoDescription: string
  seoKeywords: string
  status: PostStatus
  /** IST wall-clock "YYYY-MM-DDTHH:MM" for <input type="datetime-local">. */
  publishedAtLocal: string
  updatedAt: string | null
}

export function toIstLocal(iso: string | null): string {
  if (!iso) return ''
  const { date, time } = utcToIstParts(new Date(iso))
  return `${date}T${time}`
}

export async function loadCategories(): Promise<AdminCategory[]> {
  return db
    .select({ id: blog_categories.id, slug: blog_categories.slug, name: blog_categories.name, description: blog_categories.description, brand: blog_categories.brand, sort: blog_categories.sort })
    .from(blog_categories)
    .orderBy(asc(blog_categories.sort), asc(blog_categories.slug))
    .all()
}

export async function loadDoctors(): Promise<DoctorOption[]> {
  const rows = db.select({ id: doctors.id, name: doctors.name, active: doctors.active }).from(doctors).orderBy(asc(doctors.sort)).all()
  return rows.map((d) => ({ id: d.id, name: `${tx(d.name, 'en')}${d.active ? '' : ' (inactive)'}` }))
}

/** Condition / treatment / service slugs, suggested as tags so posts link up with those pages. */
export async function loadTopics(): Promise<TopicOption[]> {
  const rows = db
    .select({ slug: content_pages.slug, title: content_pages.title, type: content_pages.type })
    .from(content_pages)
    .where(eq(content_pages.locale, 'en'))
    .orderBy(pageTypeOrder, asc(content_pages.title))
    .all()
  const seen = new Set<string>()
  return rows.filter((r) => (seen.has(r.slug) ? false : (seen.add(r.slug), true)))
}

export async function loadPost(id: string): Promise<{ post: EditorPost; siblings: { id: string; locale: string; status: PostStatus }[] } | null> {
  const row = await db.query.blog_posts.findFirst({
    where: eq(blog_posts.id, id),
    with: { blog_post_categories: { columns: { category_id: true } } },
  })
  if (!row) return null
  const siblings = db
    .select({ id: blog_posts.id, locale: blog_posts.locale, status: blog_posts.status })
    .from(blog_posts)
    .where(and(eq(blog_posts.translation_group, row.translation_group), ne(blog_posts.id, row.id)))
    .all()
  const cats = row.blog_post_categories
  return {
    post: {
      id: row.id,
      locale: row.locale === 'hi' ? 'hi' : 'en',
      translationGroup: row.translation_group,
      title: row.title,
      slug: row.slug,
      excerpt: row.excerpt ?? '',
      coverImage: row.cover_image ?? '',
      coverAlt: row.cover_alt ?? '',
      content: (row.content as JSONNode | null) ?? null,
      categoryIds: cats.map((c) => c.category_id),
      tags: row.tags ?? [],
      authorId: row.author_id ?? '',
      reviewedBy: row.reviewed_by ?? '',
      reviewedAt: row.reviewed_at ?? '',
      faqs: cleanFaqs(row.faqs),
      seoTitle: row.seo_title ?? '',
      seoDescription: row.seo_description ?? '',
      seoKeywords: row.seo_keywords ?? '',
      status: row.status,
      publishedAtLocal: toIstLocal(row.published_at),
      updatedAt: row.updated_at,
    },
    siblings,
  }
}

export function emptyPost(defaultDoctor: string | null): EditorPost {
  return {
    id: null,
    locale: 'en',
    translationGroup: null,
    title: '',
    slug: '',
    excerpt: '',
    coverImage: '',
    coverAlt: '',
    content: null,
    categoryIds: [],
    tags: [],
    authorId: defaultDoctor ?? '',
    reviewedBy: defaultDoctor ?? '',
    reviewedAt: '',
    faqs: [],
    seoTitle: '',
    seoDescription: '',
    seoKeywords: '',
    status: 'draft',
    publishedAtLocal: '',
    updatedAt: null,
  }
}
