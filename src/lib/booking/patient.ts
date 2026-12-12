import 'server-only'
import { and, desc, eq, gt, ne } from 'drizzle-orm'
import { db, appointments, services, doctors } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { audit, type PatientActor } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { staffText } from '@/lib/notify/templates/booking'
import { runAfter } from '@/lib/after'
import { istToday, type ISODate } from '@/lib/time'
import { loadAvailability } from './data'
import { loadAppointment, sendPatientNotice, sendStaffAlert, syncCalendar, type AppointmentContext } from './notices'
import { allowedPaymentModes } from './policy'
import { markLeadBooked } from './lead'

/**
 * What a signed-in patient does with their own appointments (the patient app), and the "pay at
 * the clinic instead" switch shared with the website's payment step.
 */

/** The patient's appointments, newest first. Unpaid holds that ran out are left out. */
export async function listPatientAppointments(patientId: string) {
  return db
    .select({
      id: appointments.id,
      ref: appointments.ref,
      start_at: appointments.start_at,
      end_at: appointments.end_at,
      status: appointments.status,
      mode: appointments.mode,
      payment_mode: appointments.payment_mode,
      fee_paise: appointments.fee_paise,
      hold_expires_at: appointments.hold_expires_at,
      service_name: services.name,
      doctor_name: doctors.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.service_id))
    .innerJoin(doctors, eq(doctors.id, appointments.doctor_id))
    .where(and(eq(appointments.patient_id, patientId), ne(appointments.status, 'expired')))
    .orderBy(desc(appointments.start_at))
    .limit(200)
}

/** One of the patient's own appointments, or null (someone else's looks the same as a missing one). */
export async function findPatientAppointment(patientId: string, id: string): Promise<AppointmentContext | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const ctx = await loadAppointment(id)
  return ctx && ctx.appt.patient_id === patientId ? ctx : null
}

/** Free times to move an appointment to, under the public booking rules (its own slot doesn't block). */
export function patientRescheduleAvailability(ctx: AppointmentContext, from: ISODate | null, days: number) {
  return loadAvailability(ctx.doctor, ctx.service, from ?? istToday(), days, { excludeAppointmentId: ctx.appt.id })
}

/**
 * From the payment step: keep the reserved time and pay at the clinic instead, where the service
 * allows it for this consultation mode. Returns false when the hold ended or the switch isn't allowed.
 */
export async function switchHeldToClinic(ctx: AppointmentContext, opts: { manageToken?: string | null; actor?: PatientActor | null } = {}): Promise<boolean> {
  if (ctx.appt.status !== 'held' || !allowedPaymentModes(ctx.service, ctx.appt.mode).includes('at_clinic')) return false
  // A hold that is still live occupies its slot, so confirming it needs no overlap check.
  const data = affectedRows(
    await db
      .update(appointments)
      .set({ status: 'confirmed', payment_mode: 'at_clinic', hold_expires_at: null })
      .where(and(eq(appointments.id, ctx.appt.id), eq(appointments.status, 'held'), gt(appointments.hold_expires_at, iso()))),
  )
  if (!data) return false
  await markLeadBooked(ctx.appt.id)
  await audit(opts.actor ?? null, 'appointment.switch_to_clinic_payment', 'appointment', ctx.appt.id, {
    before: { status: 'held', payment_mode: 'online' },
    after: { status: 'confirmed', payment_mode: 'at_clinic' },
  })
  runAfter('switch-to-clinic', async () => {
    const next = await loadAppointment(ctx.appt.id)
    if (!next) return
    await syncCalendar(next)
    await sendPatientNotice('received', next, { manageToken: opts.manageToken })
    await sendStaffAlert(
      staffText.newBooking({
        ref: next.appt.ref,
        patientName: next.patient.name,
        patientPhone: next.patient.phone,
        serviceName: tx(next.service.name, 'en'),
        startAt: next.appt.start_at,
        source: next.appt.source,
        paymentMode: 'at_clinic',
        feePaise: next.appt.fee_paise,
      }),
      next.appt.id,
    )
  })
  return true
}
