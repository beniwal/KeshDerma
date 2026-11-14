import 'server-only'
import type { Database } from '@/lib/supabase/database.types'
import type { PageType } from '@/lib/data/content'
import { sessionDb } from '@/lib/supabase/clients'
import { normalizeBody } from '@/components/content/schema'
import type { EditorPage, RelatedOption } from './PageEditor'

type Row = Database['public']['Tables']['content_pages']['Row']

/** Map a row to the editor's plain, fully controlled shape. */
export function toEditorPage(row: Row): EditorPage {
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
    sort: 100,
    body: {},
  }
}

/** Every page (English title preferred) for the "Related pages" picker. */
export async function relatedOptions(): Promise<RelatedOption[]> {
  const db = await sessionDb()
  const { data } = await db.from('content_pages').select('type, slug, title, locale').order('type').order('sort').order('slug')
  const bySlug = new Map<string, RelatedOption>()
  for (const r of data ?? []) {
    const key = `${r.type}:${r.slug}`
    if (!bySlug.has(key) || r.locale === 'en') bySlug.set(key, { type: r.type, slug: r.slug, title: r.title })
  }
  return [...bySlug.values()]
}
