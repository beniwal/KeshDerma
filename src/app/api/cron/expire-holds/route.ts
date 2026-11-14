import { serviceDb } from '@/lib/supabase/clients'
import { isCronAuthorized, unauthorized } from '@/lib/booking/cron'

/**
 * Release unpaid holds whose payment window has passed. pg_cron already runs
 * `select public.expire_stale_holds()` every minute ("kd-expire-holds"); this route lets an
 * external scheduler do the same. Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  const { data, error } = await serviceDb().rpc('expire_stale_holds')
  if (error) {
    console.error('[cron:expire-holds]', error.message)
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
  return Response.json({ ok: true, expired: data ?? 0 }, { headers: { 'Cache-Control': 'no-store' } })
}

export const GET = POST
