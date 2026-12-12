import 'server-only'
import { asc, sql } from 'drizzle-orm'
import { db, content_pages } from '@/lib/db'
import type { Row } from '@/lib/db/types'
import type { PageType } from '@/lib/data/content'
import { normalizeBody } from '@/components/content/schema'
import type { EditorPage, RelatedOption } from './PageEditor'

/** Page types in their natural order (condition, treatment, service) rather than alphabetical. */
export const pageTypeOrder = sql`case ${content_pages.type} when 'condition' then 0 when 'treatment' then 1 else 2 end`

/** Map a row to the editor's plain, fully controlled shape. */
export function toEditorPage(row: Row<'content_pages'>): EditorPage {
  return {
    id: row.id,
    type: row.type,
    slug: row.slug,
    locale: row.locale === 'hi' ? 'hi' : 'en',
    brand: row.brand,
    title: row.title,
    headline: row.headline ?? '',
    summary: row.summary ?? '',
    icon: row.icon ?? '',
    hero_image: row.hero_image ?? '',
    related_slugs: row.related_slugs,
    seo_title: row.seo_title ?? '',
    seo_description: row.seo_description ?? '',
    seo_keywords: row.seo_keywords ?? '',
    sort: row.sort,
    body: normalizeBody(row.body),
  }
}

export function blankEditorPage(type: PageType, locale: 'en' | 'hi'): EditorPage {
  return {
    type,
    slug: '',
    locale,
    brand: type === 'treatment' ? 'kesh' : 'derma',
    title: '',
    headline: '',
    summary: '',
    icon: '',
    hero_image: '',
    related_slugs: [],
    seo_title: '',
    seo_description: '',
    seo_keywords: '',
    sort: 100,
    body: {},
  }
}

/** Every page (English title preferred) for the "Related pages" picker. */
export async function relatedOptions(): Promise<RelatedOption[]> {
  const rows = db
    .select({ type: content_pages.type, slug: content_pages.slug, title: content_pages.title, locale: content_pages.locale })
    .from(content_pages)
    .orderBy(pageTypeOrder, asc(content_pages.sort), asc(content_pages.slug))
    .all()
  const bySlug = new Map<string, RelatedOption>()
  for (const r of rows) {
    const key = `${r.type}:${r.slug}`
    if (!bySlug.has(key) || r.locale === 'en') bySlug.set(key, { type: r.type, slug: r.slug, title: r.title })
  }
  return [...bySlug.values()]
}
