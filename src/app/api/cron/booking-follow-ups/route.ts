import { isCronAuthorized, runLeadFollowUps, unauthorized } from '@/lib/booking/cron'

/**
 * Front-desk alerts for online bookings left unfinished (every 5 minutes, from src/lib/scheduler.ts).
 * Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  try {
    const result = await runLeadFollowUps()
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[cron:booking-follow-ups]', err instanceof Error ? err.message : err)
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
}

/** Some external schedulers call GET with the same bearer header. */
export const GET = POST
