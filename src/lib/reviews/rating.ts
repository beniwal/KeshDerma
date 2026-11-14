/**
 * Rating arithmetic. Pure, no server imports.
 *
 * Honesty note: these figures are for staff dashboards and for Google's own aggregate. The public site
 * never shows an average computed from hand-picked (approved) testimonials or from sample content.
 */

export type RatingValue = 1 | 2 | 3 | 4 | 5

export type RatingAggregate = {
  /** Mean of valid ratings, rounded to one decimal, or null when there are none. */
  average: number | null
  count: number
  distribution: Record<RatingValue, number>
}

export function isRatingValue(v: unknown): v is RatingValue {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5
}

/** Average and distribution of 1–5 star ratings. Invalid and empty values are ignored. */
export function aggregateRatings(values: Iterable<number | null | undefined>): RatingAggregate {
  const distribution: Record<RatingValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let sum = 0
  let count = 0
  for (const v of values) {
    if (!isRatingValue(v)) continue
    distribution[v] += 1
    sum += v
    count += 1
  }
  return { average: count ? roundRating(sum / count) : null, count, distribution }
}

/** Round to one decimal place the way review sites display ratings (4.85 -> 4.9). */
export function roundRating(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10
}

/** "4.8" style label; whole numbers keep one decimal ("5.0"). */
export function formatRating(value: number, locale = 'en-IN'): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(roundRating(value))
}

/** Share of ratings at a star level, as a whole percentage (for distribution bars). */
export function ratingShare(agg: RatingAggregate, star: RatingValue): number {
  return agg.count ? Math.round((agg.distribution[star] / agg.count) * 100) : 0
}
