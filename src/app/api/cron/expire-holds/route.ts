import { expireStaleHolds } from '@/lib/db/procedures'
import { errorMessage } from '@/lib/db/errors'
import { isCronAuthorized, unauthorized } from '@/lib/booking/cron'

/**
 * Release unpaid holds whose payment window has passed. The built-in scheduler
 * (src/lib/scheduler.ts) calls this every minute; an external scheduler can call it instead.
 * Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  let expired: number
  try {
    expired = await expireStaleHolds()
  } catch (e) {
    console.error('[cron:expire-holds]', errorMessage(e))
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
  return Response.json({ ok: true, expired }, { headers: { 'Cache-Control': 'no-store' } })
}

export const GET = POST
