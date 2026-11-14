import { isCronAuthorized, runReminders, unauthorized } from '@/lib/booking/cron'

/**
 * WhatsApp/email appointment reminders (pg_cron "kd-reminders", every 10 minutes).
 * Windows come from booking settings (reminderHoursBefore); each reminder is sent once.
 * Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  try {
    const result = await runReminders()
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[cron:reminders]', err instanceof Error ? err.message : err)
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
}

/** Some schedulers (e.g. Vercel Cron) call GET with the same bearer header. */
export const GET = POST
