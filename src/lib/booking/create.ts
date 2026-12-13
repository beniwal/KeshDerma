import 'server-only'
import { bookAppointment } from '@/lib/db/procedures'
import { DbError, errorMessage, isSlotTaken } from '@/lib/db/errors'
import { getBookingSettingsFresh } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { audit } from '@/lib/audit'
import { staffText } from '@/lib/notify/templates/booking'
import { utcToIstParts } from '@/lib/time'
import { findSlot } from './slots'
import { loadAvailability, type AppointmentRow, type DoctorRow, type ServiceRow } from './data'
import { allowedPaymentModes, type PaymentChoice } from './policy'
import { newManageToken } from './tokens'
import { bookedNoticeKind, loadAppointment, sendPatientNotice, sendStaffAlert, syncCalendar } from './notices'
import { runAfter } from '@/lib/after'

export type BookSlotInput = {
  service: ServiceRow
  doctor: DoctorRow
  startISO: string
  mode: 'in_clinic' | 'video'
  name: string
  phone: string // E.164
  email: string | null
  concern: string | null
  paymentMode: PaymentChoice
  source: 'online' | 'walk_in' | 'phone' | 'admin'
  locale: 'en' | 'hi'
  /** Staff member creating the booking (walk-in / phone). */
  actor?: { id: string; email: string } | null
  /** Skip the patient WhatsApp/email (e.g. walk-in standing at the desk). */
  notifyPatient?: boolean
  consent?: boolean
}

export type BookSlotResult =
  | { ok: true; appointment: AppointmentRow; token: string }
  | { ok: false; error: 'slot_taken' | 'mode_not_offered' | 'payment_not_allowed' | 'unavailable' | 'failed' }

/**
 * Book one slot: re-check it with the slot engine, then insert through bookAppointment, whose
 * no-overlap check under the doctor lock makes it race-safe (two patients clicking the same time:
 * one wins, the other gets a slot-taken error → "slot just taken"). Confirmed bookings get
 * messages and a calendar event after the response; online bookings stay "held" until payment.
 */
export async function bookSlot(input: BookSlotInput): Promise<BookSlotResult> {
  const { service, doctor } = input
  if (!service.modes.includes(input.mode)) return { ok: false, error: 'mode_not_offered' }
  const staff = Boolean(input.actor)
  if (!staff && !allowedPaymentModes(service, input.mode).includes(input.paymentMode)) {
    return { ok: false, error: 'payment_not_allowed' }
  }

  const date = utcToIstParts(new Date(input.startISO)).date
  const days = await loadAvailability(doctor, service, date, 1, { staff })
  const slot = findSlot(days, input.startISO)
  if (!slot || !slot.available) return { ok: false, error: 'slot_taken' }

  const settings = await getBookingSettingsFresh()
  const { token, hash } = newManageToken()
  // The booking runs in one transaction that locks the doctor row first, so simultaneous requests
  // for overlapping slots are serialised: the first commits and the next fails cleanly (slot taken).
  let appointment: AppointmentRow
  try {
    appointment = await bookAppointment({
      doctorId: doctor.id,
      serviceId: service.id,
      startAt: slot.start,
      mode: input.mode,
      patientName: input.name,
      phone: input.phone,
      email: input.email,
      concern: input.concern,
      paymentMode: input.paymentMode,
      source: input.source,
      holdMinutes: settings.holdMinutes,
      tokenHash: hash,
      locale: input.locale,
      createdBy: input.actor?.id ?? null,
      // Self-service bookings (the website, the patient app) never change an existing patient's
      // details: the website does not verify the phone number. Staff can.
      updateContact: staff,
    })
  } catch (e) {
    if (isSlotTaken(e)) return { ok: false, error: 'slot_taken' }
    // mode_not_offered is 'invalid'; service_not_found / doctor_not_found are 'not_found'.
    if (e instanceof DbError) return { ok: false, error: e.code === 'invalid' ? 'mode_not_offered' : 'unavailable' }
    console.error('[booking] bookAppointment failed', errorMessage(e))
    return { ok: false, error: 'failed' }
  }

  await audit(input.actor ?? null, staff ? 'appointment.create_staff' : 'appointment.book_online', 'appointment', appointment.id, {
    after: {
      ref: appointment.ref,
      start_at: appointment.start_at,
      status: appointment.status,
      source: appointment.source,
      payment_mode: appointment.payment_mode,
      ...(input.consent ? { consent: { purpose: 'appointment_management', given_at: new Date().toISOString() } } : {}),
    },
  })

  if (appointment.status === 'confirmed') {
    runAfter('booking-confirmed', async () => {
      const ctx = await loadAppointment(appointment.id)
      if (!ctx) return
      await syncCalendar(ctx)
      if (input.notifyPatient !== false) await sendPatientNotice(bookedNoticeKind(ctx, 0), ctx, { manageToken: token })
      if (!staff) {
        await sendStaffAlert(
          staffText.newBooking({
            ref: ctx.appt.ref,
            patientName: ctx.patient.name,
            patientPhone: ctx.patient.phone,
            serviceName: tx(ctx.service.name, 'en'),
            startAt: ctx.appt.start_at,
            source: ctx.appt.source,
            paymentMode: ctx.appt.payment_mode,
            feePaise: ctx.appt.fee_paise,
          }),
          ctx.appt.id,
        )
      }
    })
  }
  return { ok: true, appointment, token }
}
