import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import { db, results_cases, testimonials } from '@/lib/db'
import { TAGS } from '@/lib/cache-tags'
import type { Locale } from '@/i18n/config'
import type { Enums } from '@/lib/db/types'
import { isI18nText, type I18nText } from '@/lib/i18n-text'

export type Brand = Enums['brand_line']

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

const TESTIMONIAL_COLUMNS = {
  id: testimonials.id,
  display_name: testimonials.display_name,
  city: testimonials.city,
  rating: testimonials.rating,
  body: testimonials.body,
  locale: testimonials.locale,
  youtube_id: testimonials.youtube_id,
  condition_slug: testimonials.condition_slug,
  brand: testimonials.brand,
  source: testimonials.source,
  featured: testimonials.featured,
  is_sample: testimonials.is_sample,
  approved_at: testimonials.approved_at,
  created_at: testimonials.created_at,
}

/** Every approved testimonial (only approved rows are ever public). Cached. */
export async function listApprovedTestimonials(): Promise<PublicTestimonial[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.testimonials)
  const data = await db
    .select(TESTIMONIAL_COLUMNS)
    .from(testimonials)
    .where(eq(testimonials.status, 'approved'))
    // MySQL sorts nulls last in descending order, so undated approvals come after dated ones.
    .orderBy(desc(testimonials.featured), desc(testimonials.approved_at), desc(testimonials.created_at), desc(testimonials.id))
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

const RESULT_COLUMNS = {
  id: results_cases.id,
  brand: results_cases.brand,
  condition_slug: results_cases.condition_slug,
  title: results_cases.title,
  summary: results_cases.summary,
  duration_weeks: results_cases.duration_weeks,
  before_public_url: results_cases.before_public_url,
  after_public_url: results_cases.after_public_url,
  published_at: results_cases.published_at,
  sort: results_cases.sort,
}

/**
 * Published before/after cases. The database only allows `published` with written consent on file
 * covering the website, so anything returned here is publishable. Cached under TAGS.results.
 */
export async function listPublishedResults(): Promise<PublicResultCase[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.results)
  const data = await db
    .select(RESULT_COLUMNS)
    .from(results_cases)
    .where(and(eq(results_cases.published, true), isNull(results_cases.consent_withdrawn_at)))
    // Descending puts null publish dates last in MySQL.
    .orderBy(asc(results_cases.sort), desc(results_cases.published_at))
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
