import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { getBookingSettingsFresh } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { audit } from '@/lib/audit'
import { staffText } from '@/lib/notify/templates/booking'
import { utcToIstParts } from '@/lib/time'
import { findSlot } from './slots'
import { loadAvailability, type AppointmentRow, type DoctorRow, type ServiceRow } from './data'
import { allowedPaymentModes, type PaymentChoice } from './policy'
import { newManageToken } from './tokens'
import { bookedNoticeKind, loadAppointment, runAfter, sendPatientNotice, sendStaffAlert, syncCalendar } from './notices'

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
 * Book one slot: re-check it with the slot engine, then insert through book_appointment, which
 * the exclusion constraint makes race-safe (two patients clicking the same time: one wins, the
 * other gets 23P01 → "slot just taken"). Confirmed bookings get messages and a calendar event
 * after the response; online bookings stay "held" until payment.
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
  const call = () => serviceDb().rpc('book_appointment', {
    p_doctor_id: doctor.id,
    p_service_id: service.id,
    p_start_at: slot.start,
    p_mode: input.mode,
    p_patient_name: input.name,
    p_phone: input.phone,
    p_email: input.email ?? '',
    p_concern: input.concern ?? '',
    p_payment_mode: input.paymentMode,
    p_source: input.source,
    p_hold_minutes: settings.holdMinutes,
    p_token_hash: hash,
    p_locale: input.locale,
    ...(input.actor ? { p_created_by: input.actor.id } : {}),
  })
  let { data, error } = await call()
  // Two simultaneous inserts for overlapping slots can make Postgres abort one of them as a
  // deadlock (40P01) while checking the exclusion constraint. Retry once: by then the winner has
  // committed and the retry fails cleanly with 23P01 (or succeeds if the winner rolled back).
  if (error?.code === '40P01' || error?.code === '40001') ({ data, error } = await call())
  if (error) {
    if (error.code === '23P01' || error.code === '40P01' || error.code === '40001') return { ok: false, error: 'slot_taken' }
    if (error.code === '22023') return { ok: false, error: 'mode_not_offered' }
    if (error.code === 'P0002') return { ok: false, error: 'unavailable' }
    console.error('[booking] book_appointment failed', error.code, error.message)
    return { ok: false, error: 'failed' }
  }
  const appointment = data as AppointmentRow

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
