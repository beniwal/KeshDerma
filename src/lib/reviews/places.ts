import { z } from 'zod'

/**
 * Google Places API (New) response mapping. Pure, no server imports, so it can be unit tested.
 * Reviews are stored and shown exactly as Google returns them: the reviewer's original words,
 * their name, photo and profile link, and the place link for attribution.
 */

export const PLACES_FIELD_MASK = 'rating,userRatingCount,reviews,googleMapsUri'

export function placeDetailsUrl(placeId: string, languageCode = 'en'): string {
  return `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${languageCode}`
}

export type GoogleReview = {
  author: string
  authorUri: string | null
  photoUri: string | null
  rating: number
  text: string
  /** BCP-47 language of `text` as reported by Google, when known. */
  language: string | null
  relativeTime: string
  publishTime: string | null
  /** Link to this review on Google Maps, when Google provides one. */
  uri: string | null
}

export type PlaceReviews = {
  rating: number | null
  total: number | null
  reviews: GoogleReview[]
  placeUrl: string | null
}

const localizedText = z.object({ text: z.string().optional(), languageCode: z.string().optional() }).partial()

const placesReview = z
  .object({
    rating: z.number().optional(),
    text: localizedText.optional(),
    originalText: localizedText.optional(),
    relativePublishTimeDescription: z.string().optional(),
    publishTime: z.string().optional(),
    googleMapsUri: z.string().optional(),
    authorAttribution: z
      .object({ displayName: z.string().optional(), uri: z.string().optional(), photoUri: z.string().optional() })
      .partial()
      .optional(),
  })
  .loose()

const placesResponse = z
  .object({
    rating: z.number().optional(),
    userRatingCount: z.number().optional(),
    googleMapsUri: z.string().optional(),
    reviews: z.array(z.unknown()).optional(),
  })
  .loose()

function httpsUrl(value: string | undefined | null): string | null {
  if (!value) return null
  const v = value.startsWith('//') ? `https:${value}` : value
  try {
    const u = new URL(v)
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

function clampRating(v: number | undefined): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  return Math.min(5, Math.max(0, Math.round(v * 10) / 10))
}

/** Map a raw Places API (New) place response to the shape stored in google_review_snapshots. */
export function mapPlacesResponse(json: unknown): PlaceReviews {
  const parsed = placesResponse.safeParse(json)
  if (!parsed.success) return { rating: null, total: null, reviews: [], placeUrl: null }
  const place = parsed.data
  const reviews: GoogleReview[] = []
  for (const raw of place.reviews ?? []) {
    const r = placesReview.safeParse(raw)
    if (!r.success) continue
    const review = r.data
    const rating = typeof review.rating === 'number' ? Math.round(review.rating) : NaN
    if (!(rating >= 1 && rating <= 5)) continue
    // Prefer the reviewer's own words over Google's machine translation.
    const source = review.originalText?.text?.trim() ? review.originalText : review.text
    reviews.push({
      author: review.authorAttribution?.displayName?.trim() || 'Google user',
      authorUri: httpsUrl(review.authorAttribution?.uri),
      photoUri: httpsUrl(review.authorAttribution?.photoUri),
      rating,
      text: source?.text?.trim() ?? '',
      language: source?.languageCode ?? null,
      relativeTime: review.relativePublishTimeDescription ?? '',
      publishTime: review.publishTime ?? null,
      uri: httpsUrl(review.googleMapsUri),
    })
  }
  const total = typeof place.userRatingCount === 'number' && place.userRatingCount >= 0 ? Math.round(place.userRatingCount) : null
  return {
    rating: clampRating(place.rating),
    total,
    reviews,
    placeUrl: httpsUrl(place.googleMapsUri),
  }
}

/** Google error payloads look like {"error": {"code": 403, "message": "...", "status": "PERMISSION_DENIED"}}. */
export function placesErrorMessage(status: number, json: unknown): string {
  const err = (json as { error?: { message?: string; status?: string } } | null)?.error
  const detail = [err?.status, err?.message].filter(Boolean).join(': ')
  return `Places API HTTP ${status}${detail ? ` – ${detail}` : ''}`.slice(0, 500)
}

/** Validates the stored reviews JSON read back from the database (drops anything malformed). */
const storedReview = z.object({
  author: z.string(),
  authorUri: z.string().nullable().catch(null),
  photoUri: z.string().nullable().catch(null),
  rating: z.number().int().min(1).max(5),
  text: z.string().catch(''),
  language: z.string().nullable().catch(null),
  relativeTime: z.string().catch(''),
  publishTime: z.string().nullable().catch(null),
  uri: z.string().nullable().catch(null),
})

export function parseStoredReviews(value: unknown): GoogleReview[] {
  if (!Array.isArray(value)) return []
  const out: GoogleReview[] = []
  for (const item of value) {
    const r = storedReview.safeParse({ language: null, uri: null, ...(item as object) })
    if (r.success) out.push(r.data)
  }
  return out
}
