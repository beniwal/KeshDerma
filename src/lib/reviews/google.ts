import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { env, integrations } from '@/lib/env'
import { publicDb, serviceDb } from '@/lib/supabase/clients'
import { getClinicFresh } from '@/lib/settings'
import { TAGS } from '@/lib/cache-tags'
import type { Database, Json } from '@/lib/supabase/database.types'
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

type SnapshotInsert = Database['public']['Tables']['google_review_snapshots']['Insert']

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
  const db = serviceDb()
  const clinic = await getClinicFresh()
  const placeId = clinic.googlePlaceId.trim()

  let error: string | null = null
  let data: PlaceReviews | null = null
  if (!integrations.googlePlaces) error = 'GOOGLE_PLACES_API_KEY is not set on the server.'
  else if (!placeId) error = 'No Google Place ID in Settings → Clinic.'
  else {
    try {
      data = await fetchPlaceReviews(placeId, env.google.placesKey!)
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
        reviews: data!.reviews as unknown as Json[],
        place_url: data!.placeUrl,
      }
  const { data: inserted, error: insErr } = await db.from('google_review_snapshots').insert(row).select('id').single()
  if (insErr) console.error('[reviews] could not store snapshot', insErr.message)

  await pruneSnapshots().catch((err) => console.error('[reviews] prune failed', err))

  if (error) return { ok: false, error, snapshotId: inserted?.id ?? null }
  return { ok: true, rating: data!.rating, total: data!.total, reviews: data!.reviews.length, snapshotId: inserted?.id ?? null }
}

/** Delete snapshots older than the display window, always keeping the newest successful one. */
async function pruneSnapshots(): Promise<void> {
  const db = serviceDb()
  const cutoff = new Date(Date.now() - SNAPSHOT_MAX_AGE_DAYS * 86_400_000).toISOString()
  const { data: latest } = await db
    .from('google_review_snapshots')
    .select('id')
    .is('error', null)
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  let q = db.from('google_review_snapshots').delete().lt('fetched_at', cutoff)
  if (latest) q = q.neq('id', latest.id)
  await q
}

/**
 * Latest successful snapshot for the public site, or null (then badges hide and sliders show only
 * approved testimonials). Cached; the cron and the admin "Refresh now" invalidate TAGS.reviews.
 */
export async function getGoogleReviews(): Promise<GoogleReviewsSnapshot | null> {
  'use cache'
  cacheLife('days')
  cacheTag(TAGS.reviews)
  const cutoff = new Date(Date.now() - SNAPSHOT_MAX_AGE_DAYS * 86_400_000).toISOString()
  const { data, error } = await publicDb()
    .from('google_review_snapshots')
    .select('fetched_at, rating, total, reviews, place_url')
    .is('error', null)
    .not('rating', 'is', null)
    .gte('fetched_at', cutoff)
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('[reviews] snapshot read failed', error.message)
    return null
  }
  if (!data || data.rating == null) return null
  return {
    fetchedAt: data.fetched_at,
    rating: Number(data.rating),
    total: data.total,
    reviews: parseStoredReviews(data.reviews),
    placeUrl: data.place_url,
  }
}

/** Status for the admin Google tab (request-time, service role). */
export async function getReviewsSyncStatus() {
  const db = serviceDb()
  const [{ data: last }, { data: lastOk }, clinic] = await Promise.all([
    db.from('google_review_snapshots').select('id, fetched_at, error').order('fetched_at', { ascending: false }).limit(1).maybeSingle(),
    db
      .from('google_review_snapshots')
      .select('id, fetched_at, rating, total, reviews, place_url')
      .is('error', null)
      .order('fetched_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    getClinicFresh(),
  ])
  return {
    keyConfigured: integrations.googlePlaces,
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
