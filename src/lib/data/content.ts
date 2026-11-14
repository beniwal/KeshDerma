import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { publicDb } from '@/lib/supabase/clients'
import { TAGS } from '@/lib/cache-tags'
import type { Locale } from '@/i18n/config'
import type { Database } from '@/lib/supabase/database.types'

export type PageType = Database['public']['Enums']['page_type']
export type Brand = Database['public']['Enums']['brand_line']
type Row = Database['public']['Tables']['content_pages']['Row']

/**
 * Structured body of a condition / treatment / service page (content_pages.body jsonb).
 * All fields are optional so editors can publish progressively.
 */
export type ContentBody = {
  /** Classical Ayurvedic or alternative name, e.g. "Khalitya" (shown under the title). */
  alternateName?: string
  /** Intro paragraphs. */
  overview?: string[]
  /** "Common signs" list (conditions). */
  symptoms?: string[]
  /** "Common causes / triggers" list (conditions). */
  causes?: string[]
  /** How Ayurveda understands it (dosha view), paragraphs. */
  ayurvedaView?: string[]
  /** Treatment approach as numbered steps. */
  approach?: { title: string; text: string }[]
  /** What a session involves (treatments). */
  procedure?: { title: string; text: string }[]
  /** Who it suits / does not suit (treatments). */
  suitableFor?: string[]
  notSuitableFor?: string[]
  /** Typical duration / sessions, free text, e.g. "6–8 sessions over 3 months". */
  duration?: string
  /** Diet & lifestyle tips (conditions) or preparation & aftercare (treatments). */
  lifestyle?: string[]
  /** "See a doctor promptly if…" warnings (conditions) or "tell us straight away if…" (treatments). */
  redFlags?: string[]
  /** Look-alike comparison (sivm-style): columns of named conditions with key points. */
  comparison?: { title: string; intro?: string; columns: { name: string; points: string[] }[] }
  faqs?: { q: string; a: string }[]
}

export type ContentPage = Omit<Row, 'body'> & { body: ContentBody }

export type ContentCard = Pick<ContentPage, 'id' | 'type' | 'slug' | 'locale' | 'brand' | 'title' | 'headline' | 'summary' | 'icon' | 'hero_image' | 'sort'> & {
  /** body.alternateName (e.g. "Khalitya"), for card subtitles. */
  alternate_name?: string | null
}

const CARD_COLUMNS = 'id, type, slug, locale, brand, title, headline, summary, icon, hero_image, sort, alternate_name:body->>alternateName'

/**
 * Published pages of a type for a locale (cards for grids and menus).
 * Falls back to English rows for slugs that have no Hindi version yet.
 */
export async function listContent(type: PageType, locale: Locale, brand?: Brand): Promise<ContentCard[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.contentPages)
  let q = publicDb().from('content_pages').select(CARD_COLUMNS).eq('type', type).eq('status', 'published').in('locale', locale === 'en' ? ['en'] : ['en', locale])
  if (brand && brand !== 'both') q = q.in('brand', [brand, 'both'])
  const { data, error } = await q.order('sort').order('title')
  if (error) throw new Error(`content_pages: ${error.message}`)
  const bySlug = new Map<string, ContentCard>()
  for (const row of data as ContentCard[]) {
    const existing = bySlug.get(row.slug)
    if (!existing || row.locale === locale) bySlug.set(row.slug, row)
  }
  return [...bySlug.values()].sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title))
}

/**
 * One published page. Returns the locale's version, else the English version with
 * `fallback: true` (the page should show the "English only" notice and canonicalise to /en).
 */
export async function getContentPage(
  type: PageType,
  slug: string,
  locale: Locale,
): Promise<{ page: ContentPage; fallback: boolean; available: Locale[] } | null> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.contentPages, TAGS.contentPage(type, slug))
  const { data, error } = await publicDb()
    .from('content_pages')
    .select('*')
    .eq('type', type)
    .eq('slug', slug)
    .eq('status', 'published')
  if (error) throw new Error(`content_pages: ${error.message}`)
  if (!data?.length) return null
  const rows = data as unknown as ContentPage[]
  const exact = rows.find((r) => r.locale === locale)
  const en = rows.find((r) => r.locale === 'en')
  const page = exact ?? en
  if (!page) return null
  return { page, fallback: !exact, available: rows.map((r) => r.locale as Locale) }
}

/** Slugs for generateStaticParams. */
export async function listContentSlugs(type: PageType): Promise<string[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.contentPages)
  const { data, error } = await publicDb().from('content_pages').select('slug').eq('type', type).eq('status', 'published')
  if (error) throw new Error(`content_pages: ${error.message}`)
  return [...new Set(data.map((r) => r.slug))]
}

/**
 * Cards for a list of slugs (related treatments/conditions), preserving the given order.
 * Pass `type` to look in one page type only (avoids a slug that exists in two types).
 */
export async function getContentCards(slugs: string[], locale: Locale, type?: PageType): Promise<ContentCard[]> {
  if (!slugs.length) return []
  const types: PageType[] = type ? [type] : ['condition', 'treatment', 'service']
  const all = (await Promise.all(types.map((t) => listContent(t, locale)))).flat()
  return slugs.map((s) => all.find((c) => c.slug === s)).filter((c): c is ContentCard => Boolean(c))
}

/** Public URL path (without locale) for a content page. */
export function contentPath(type: PageType, slug: string): string {
  return type === 'condition' ? `/conditions/${slug}` : type === 'treatment' ? `/treatments/${slug}` : `/services/${slug}`
}
