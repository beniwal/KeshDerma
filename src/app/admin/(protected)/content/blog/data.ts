import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { tx, type I18nText } from '@/lib/i18n-text'
import { cleanFaqs, type Faq, type JSONNode } from '@/lib/blog/content'
import { utcToIstParts } from '@/lib/time'
import type { Database } from '@/lib/supabase/database.types'

export type PostStatus = Database['public']['Enums']['content_status']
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
  const { data, error } = await serviceDb().from('blog_categories').select('id, slug, name, description, brand, sort').order('sort').order('slug')
  if (error) throw new Error(error.message)
  return data as unknown as AdminCategory[]
}

export async function loadDoctors(): Promise<DoctorOption[]> {
  const { data, error } = await serviceDb().from('doctors').select('id, name, active').order('sort')
  if (error) throw new Error(error.message)
  return data.map((d) => ({ id: d.id, name: `${tx(d.name, 'en')}${d.active ? '' : ' (inactive)'}` }))
}

/** Condition / treatment / service slugs, suggested as tags so posts link up with those pages. */
export async function loadTopics(): Promise<TopicOption[]> {
  const { data, error } = await serviceDb().from('content_pages').select('slug, title, type, locale').eq('locale', 'en').order('type').order('title')
  if (error) throw new Error(error.message)
  const seen = new Set<string>()
  return data.filter((r) => (seen.has(r.slug) ? false : (seen.add(r.slug), true))).map((r) => ({ slug: r.slug, title: r.title, type: r.type }))
}

export async function loadPost(id: string): Promise<{ post: EditorPost; siblings: { id: string; locale: string; status: PostStatus }[] } | null> {
  const db = serviceDb()
  const { data: row } = await db.from('blog_posts').select('*, blog_post_categories(category_id)').eq('id', id).maybeSingle()
  if (!row) return null
  const { data: siblings } = await db
    .from('blog_posts')
    .select('id, locale, status')
    .eq('translation_group', row.translation_group)
    .neq('id', row.id)
  const cats = (row as unknown as { blog_post_categories: { category_id: string }[] }).blog_post_categories ?? []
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
      status: row.status,
      publishedAtLocal: toIstLocal(row.published_at),
      updatedAt: row.updated_at,
    },
    siblings: siblings ?? [],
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
    status: 'draft',
    publishedAtLocal: '',
    updatedAt: null,
  }
}
