import 'server-only'
import { randomInt } from 'node:crypto'
import { and, eq, gt, inArray, isNull } from 'drizzle-orm'
import { db, app_sessions, appointments, otp_challenges, patients } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import { audit, patientActor } from '@/lib/audit'
import { cancelAppointment } from '@/lib/booking/lifecycle'

/**
 * "Delete my account" in the patient app (both app stores require it). Upcoming appointments are
 * cancelled under the normal policy (the clinic is told). Then the patient record is anonymised:
 * name and email are cleared and the phone becomes a "+999…" placeholder, so the real number can
 * sign up again as a new patient. Visits, payments and invoices stay, because the clinic must keep
 * medical and GST records; the privacy policy says so.
 */
export async function deletePatientAccount(patientId: string): Promise<{ cancelled: number }> {
  const [patient] = await db.select().from(patients).where(eq(patients.id, patientId))
  if (!patient || patient.deleted_at) return { cancelled: 0 }
  const actor = patientActor(patientId)

  const upcoming = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(eq(appointments.patient_id, patientId), inArray(appointments.status, ['held', 'confirmed']), gt(appointments.start_at, iso())))
  let cancelled = 0
  for (const a of upcoming) {
    // No actor: in lifecycle an actor means staff (staff rules, refunds recorded against a user).
    const res = await cancelAppointment(a.id, 'patient', 'Patient deleted their app account', undefined, { notify: false })
    if (res.ok) cancelled++
  }

  // "+999" is not an assigned country code, so the placeholder can never be a real number.
  const placeholder = `+999${String(randomInt(0, 1e12)).padStart(12, '0')}`
  const now = iso()
  await withTx(db, async (tx) => {
    await tx.update(patients).set({ name: 'Deleted patient', email: null, phone: placeholder, deleted_at: now }).where(eq(patients.id, patientId))
    await tx
      .update(app_sessions)
      .set({ revoked_at: now, revoked_reason: 'account_deleted', push_token: null })
      .where(and(eq(app_sessions.patient_id, patientId), isNull(app_sessions.revoked_at)))
    await tx.delete(otp_challenges).where(eq(otp_challenges.phone, patient.phone))
  })
  await audit(actor, 'patient.account_deleted', 'patient', patientId, { after: { cancelled_appointments: cancelled } })
  return { cancelled }
}
