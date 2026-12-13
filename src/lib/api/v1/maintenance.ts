import 'server-only'
import { and, eq, inArray, isNotNull, lt, or } from 'drizzle-orm'
import { db, api_idempotency, app_sessions, appointments, patients } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { env } from '@/lib/env'
import { cancelAppointment } from '@/lib/booking/lifecycle'
import { purgeOldOtps } from '@/lib/patients/otp'
import { isAppReviewPhone } from '@/lib/patients/review'

/**
 * Clean-up for the mobile apps: sign-in codes older than a day, idempotency records older
 * than a day, and sessions that ended more than 90 days ago (the devices list only shows live ones).
 */
export async function purgeAppData(now = Date.now()): Promise<{ otps: number; idempotency: number; sessions: number }> {
  const dayAgo = iso(now - 86_400_000)
  const ninetyDaysAgo = iso(now - 90 * 86_400_000)
  const otps = await purgeOldOtps(now)
  const idempotency = affectedRows(await db.delete(api_idempotency).where(lt(api_idempotency.created_at, dayAgo)))
  const sessions = affectedRows(
    await db
      .delete(app_sessions)
      .where(or(and(isNotNull(app_sessions.revoked_at), lt(app_sessions.revoked_at, ninetyDaysAgo)), lt(app_sessions.expires_at, ninetyDaysAgo))),
  )
  return { otps, idempotency, sessions }
}

/**
 * Cancels the App Review account's bookings an hour after they were made, so a reviewer testing the
 * live app never holds a real patient's slot for long. Nobody is messaged (see patients/review.ts).
 */
export async function cancelReviewBookings(now = Date.now()): Promise<number> {
  const phone = env.appReview.phone
  if (!phone || !isAppReviewPhone(phone)) return 0
  const due = await db
    .select({ id: appointments.id })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patient_id))
    .where(and(eq(patients.phone, phone), inArray(appointments.status, ['held', 'confirmed']), lt(appointments.created_at, iso(now - 3_600_000))))
  let cancelled = 0
  for (const { id } of due) {
    const res = await cancelAppointment(id, 'system', 'App Review test booking', undefined, { notify: false })
    if (res.ok) cancelled++
  }
  return cancelled
}
