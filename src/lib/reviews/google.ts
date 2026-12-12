import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { and, desc, gte, isNotNull, isNull, lt, ne } from 'drizzle-orm'
import { getGoogleConfig, googlePlacesConfigured } from '@/lib/integration-settings'
import { db, google_review_snapshots as snapshots } from '@/lib/db'
import { iso } from '@/lib/db/time'
import type { NewRow } from '@/lib/db/types'
import { getClinicFresh } from '@/lib/settings'
import { TAGS } from '@/lib/cache-tags'
import {
  PLACES_FIELD_MASK,
  mapPlacesResponse,
  parseStoredReviews,
  placeDetailsUrl,
  placesErrorMessage,
  type GoogleReview,
  type PlaceReviews,
} from './places'

export type { GoogleReview, PlaceReviews } from './places'

/**
 * Google's terms do not allow keeping Places content indefinitely, so the site only shows a snapshot
 * fetched within this window and old snapshots are pruned. The cron refreshes every six hours.
 */
export const SNAPSHOT_MAX_AGE_DAYS = 30

export type GoogleReviewsSnapshot = PlaceReviews & { fetchedAt: string }

type SnapshotInsert = NewRow<'google_review_snapshots'>

/** Fetch rating, count, reviews and the Maps link for a place from the Places API (New). */
export async function fetchPlaceReviews(placeId: string, apiKey: string): Promise<PlaceReviews> {
  const res = await fetch(placeDetailsUrl(placeId, 'en'), {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACES_FIELD_MASK,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  let json: unknown = null
  try {
    json = await res.json()
  } catch {
    // Non-JSON error bodies are reported by status code below.
  }
  if (!res.ok) throw new Error(placesErrorMessage(res.status, json))
  return mapPlacesResponse(json)
}

export type RefreshResult =
  | { ok: true; rating: number | null; total: number | null; reviews: number; snapshotId: number | null }
  | { ok: false; error: string; snapshotId: number | null }

/**
 * Fetch the clinic's Google rating and reviews and store a snapshot (errors are stored too, so the
 * admin panel can show the last failure). Never call this while rendering a page.
 */
export async function refreshReviews(): Promise<RefreshResult> {
  const clinic = await getClinicFresh()
  const placeId = clinic.googlePlaceId.trim()

  let error: string | null = null
  let data: PlaceReviews | null = null
  const google = getGoogleConfig()
  if (!googlePlacesConfigured(google)) error = 'No Google Places API key in Settings → Integrations → Google.'
  else if (!placeId) error = 'No Google Place ID in Settings → Clinic.'
  else {
    try {
      data = await fetchPlaceReviews(placeId, google.placesKey)
      if (data.rating == null) error = 'Google returned no rating for this place (check the Place ID).'
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
  }

  const row: SnapshotInsert = error
    ? { error: error.slice(0, 500), rating: null, total: null, reviews: [], place_url: data?.placeUrl ?? null }
    : {
        error: null,
        rating: data!.rating,
        total: data!.total,
        reviews: data!.reviews as unknown as SnapshotInsert['reviews'],
        place_url: data!.placeUrl,
      }
  let inserted: { id: number } | undefined
  try {
    inserted = db.insert(snapshots).values(row).returning({ id: snapshots.id }).get()
  } catch (err) {
    console.error('[reviews] could not store snapshot', err instanceof Error ? err.message : err)
  }

  await pruneSnapshots().catch((err) => console.error('[reviews] prune failed', err))

  if (error) return { ok: false, error, snapshotId: inserted?.id ?? null }
  return { ok: true, rating: data!.rating, total: data!.total, reviews: data!.reviews.length, snapshotId: inserted?.id ?? null }
}

/** Delete snapshots older than the display window, always keeping the newest successful one. */
async function pruneSnapshots(): Promise<void> {
  const cutoff = iso(Date.now() - SNAPSHOT_MAX_AGE_DAYS * 86_400_000)
  const latest = db.select({ id: snapshots.id }).from(snapshots).where(isNull(snapshots.error)).orderBy(desc(snapshots.fetched_at)).limit(1).get()
  db.delete(snapshots).where(and(lt(snapshots.fetched_at, cutoff), latest ? ne(snapshots.id, latest.id) : undefined)).run()
}

/**
 * Latest successful snapshot for the public site, or null (then badges hide and sliders show only
 * approved testimonials). Cached; the cron and the admin "Refresh now" invalidate TAGS.reviews.
 */
export async function getGoogleReviews(): Promise<GoogleReviewsSnapshot | null> {
  'use cache'
  cacheLife('days')
  cacheTag(TAGS.reviews)
  const cutoff = iso(Date.now() - SNAPSHOT_MAX_AGE_DAYS * 86_400_000)
  const data = db
    .select({
      fetched_at: snapshots.fetched_at,
      rating: snapshots.rating,
      total: snapshots.total,
      reviews: snapshots.reviews,
      place_url: snapshots.place_url,
    })
    .from(snapshots)
    .where(and(isNull(snapshots.error), isNotNull(snapshots.rating), gte(snapshots.fetched_at, cutoff)))
    .orderBy(desc(snapshots.fetched_at))
    .limit(1)
    .get()
  if (!data || data.rating == null) return null
  return {
    fetchedAt: data.fetched_at,
    rating: Number(data.rating),
    total: data.total,
    reviews: parseStoredReviews(data.reviews),
    placeUrl: data.place_url,
  }
}

/** Status for the admin Google tab (request-time). */
export async function getReviewsSyncStatus() {
  const last = db
    .select({ id: snapshots.id, fetched_at: snapshots.fetched_at, error: snapshots.error })
    .from(snapshots)
    .orderBy(desc(snapshots.fetched_at))
    .limit(1)
    .get()
  const lastOk = db
    .select({
      id: snapshots.id,
      fetched_at: snapshots.fetched_at,
      rating: snapshots.rating,
      total: snapshots.total,
      reviews: snapshots.reviews,
      place_url: snapshots.place_url,
    })
    .from(snapshots)
    .where(isNull(snapshots.error))
    .orderBy(desc(snapshots.fetched_at))
    .limit(1)
    .get()
  const clinic = await getClinicFresh()
  return {
    keyConfigured: googlePlacesConfigured(),
    placeId: clinic.googlePlaceId,
    reviewUrl: clinic.googleReviewUrl,
    lastAttempt: last ? { at: last.fetched_at, error: last.error } : null,
    lastSuccess: lastOk
      ? {
          at: lastOk.fetched_at,
          rating: lastOk.rating == null ? null : Number(lastOk.rating),
          total: lastOk.total,
          reviews: parseStoredReviews(lastOk.reviews) as GoogleReview[],
          placeUrl: lastOk.place_url,
        }
      : null,
  }
}
