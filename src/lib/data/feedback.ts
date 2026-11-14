import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { publicDb } from '@/lib/supabase/clients'
import { TAGS } from '@/lib/cache-tags'
import type { Locale } from '@/i18n/config'
import type { Database } from '@/lib/supabase/database.types'
import { isI18nText, type I18nText } from '@/lib/i18n-text'

export type Brand = Database['public']['Enums']['brand_line']

/** Public fields of an approved testimonial. Never includes the patient's real name or record links. */
export type PublicTestimonial = {
  id: string
  displayName: string
  city: string | null
  rating: number | null
  body: string | null
  locale: Locale
  youtubeId: string | null
  conditionSlug: string | null
  brand: Brand
  source: 'admin' | 'feedback_form'
  featured: boolean
  isSample: boolean
  approvedAt: string | null
  createdAt: string
}

const TESTIMONIAL_COLUMNS =
  'id, display_name, city, rating, body, locale, youtube_id, condition_slug, brand, source, featured, is_sample, approved_at, created_at'

/** Every approved testimonial (RLS also limits anonymous reads to approved rows). Cached. */
export async function listApprovedTestimonials(): Promise<PublicTestimonial[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.testimonials)
  const { data, error } = await publicDb()
    .from('testimonials')
    .select(TESTIMONIAL_COLUMNS)
    .eq('status', 'approved')
    .order('featured', { ascending: false })
    .order('approved_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) {
    console.error('[feedback] testimonials read failed', error.message)
    return []
  }
  return data.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    city: r.city,
    rating: r.rating,
    body: r.body,
    locale: r.locale === 'hi' ? 'hi' : 'en',
    youtubeId: r.youtube_id,
    conditionSlug: r.condition_slug,
    brand: r.brand,
    source: r.source === 'feedback_form' ? 'feedback_form' : 'admin',
    featured: r.featured,
    isSample: r.is_sample,
    approvedAt: r.approved_at,
    createdAt: r.created_at,
  }))
}

/** Matches a sub-brand filter: "kesh" shows kesh + both, "both"/undefined shows everything. */
export function matchesBrand(itemBrand: Brand, filter: Brand | undefined): boolean {
  if (!filter || filter === 'both') return true
  return itemBrand === filter || itemBrand === 'both'
}

/**
 * Order for sliders and grids: featured first, then the visitor's language, then real before sample,
 * then newest. Stable for equal keys.
 */
export function sortTestimonials(items: PublicTestimonial[], locale: Locale): PublicTestimonial[] {
  return items
    .map((t, i) => ({ t, i }))
    .sort(
      (a, b) =>
        Number(b.t.featured) - Number(a.t.featured) ||
        Number(b.t.locale === locale) - Number(a.t.locale === locale) ||
        Number(a.t.isSample) - Number(b.t.isSample) ||
        a.i - b.i,
    )
    .map((x) => x.t)
}

export async function getTestimonials(opts: { brand?: Brand; locale: Locale; limit?: number }): Promise<PublicTestimonial[]> {
  const all = await listApprovedTestimonials()
  const sorted = sortTestimonials(
    all.filter((t) => matchesBrand(t.brand, opts.brand)),
    opts.locale,
  )
  return typeof opts.limit === 'number' ? sorted.slice(0, Math.max(0, opts.limit)) : sorted
}

// ----------------------------------------------------------------------------- before / after

export type PublicResultCase = {
  id: string
  brand: Brand
  conditionSlug: string | null
  title: I18nText
  summary: I18nText | null
  durationWeeks: number | null
  beforeUrl: string
  afterUrl: string
  publishedAt: string | null
}

const RESULT_COLUMNS = 'id, brand, condition_slug, title, summary, duration_weeks, before_public_url, after_public_url, published_at, sort'

/**
 * Published before/after cases. The database only allows `published` with written consent on file
 * covering the website, so anything returned here is publishable. Cached under TAGS.results.
 */
export async function listPublishedResults(): Promise<PublicResultCase[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.results)
  const { data, error } = await publicDb()
    .from('results_cases')
    .select(RESULT_COLUMNS)
    .eq('published', true)
    .is('consent_withdrawn_at', null)
    .order('sort')
    .order('published_at', { ascending: false, nullsFirst: false })
  if (error) {
    console.error('[feedback] results read failed', error.message)
    return []
  }
  const out: PublicResultCase[] = []
  for (const r of data) {
    if (!r.before_public_url || !r.after_public_url || !isI18nText(r.title)) continue
    out.push({
      id: r.id,
      brand: r.brand,
      conditionSlug: r.condition_slug,
      title: r.title,
      summary: isI18nText(r.summary) && r.summary.en ? r.summary : null,
      durationWeeks: r.duration_weeks,
      beforeUrl: r.before_public_url,
      afterUrl: r.after_public_url,
      publishedAt: r.published_at,
    })
  }
  return out
}

export async function getResults(opts: { brand?: Brand; limit?: number } = {}): Promise<PublicResultCase[]> {
  const all = (await listPublishedResults()).filter((c) => matchesBrand(c.brand, opts.brand))
  return typeof opts.limit === 'number' ? all.slice(0, Math.max(0, opts.limit)) : all
}
