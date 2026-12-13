import { errorMessage } from '@/lib/db/errors'
import { isCronAuthorized, unauthorized } from '@/lib/booking/cron'
import { cancelReviewBookings, purgeAppData } from '@/lib/api/v1/maintenance'

/**
 * Hourly clean-up for the mobile apps: old sign-in codes, idempotency records and long-ended
 * sessions, and the App Review account's bookings once they are an hour old.
 * The built-in scheduler calls this. Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  try {
    const removed = await purgeAppData()
    const reviewBookingsCancelled = await cancelReviewBookings()
    return Response.json({ ok: true, removed, review_bookings_cancelled: reviewBookingsCancelled }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[cron:app-maintenance]', errorMessage(e))
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
}

export const GET = POST
