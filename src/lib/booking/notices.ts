import 'server-only'
import { and, eq, inArray } from 'drizzle-orm'
import { db, appointments, patients, payments } from '@/lib/db'
import { env } from '@/lib/env'
import { receptionWhatsapp, whatsappTemplateLang } from '@/lib/integration-settings'
import { receptionEmail } from '@/lib/email-settings'
import { getClinicFresh } from '@/lib/settings'
import type { ClinicSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { notifyEmail, notifyWhatsApp } from '@/lib/notify'
import { pushToStaff } from '@/lib/notify/staff-push'
import { pushToPatient } from '@/lib/notify/patient-push'
import { upsertEvent } from '@/lib/calendar/google'
import { isAppReviewPhone } from '@/lib/patients/review'
import {
  bookingEmail,
  staffAlertEmail,
  whatsapp,
  type BookingEmailKind,
  type BookingMessageInput,
  type ClinicContact,
  type RefundOutcome,
  type WhatsAppMessage,
} from '@/lib/notify/templates/booking'
import type { AppointmentRow, DoctorRow, PatientRow, ServiceRow } from './data'
import { icsUidFor, signedManageToken } from './tokens'

export type AppointmentContext = {
  appt: AppointmentRow
  patient: PatientRow
  service: ServiceRow
  doctor: DoctorRow
}

/** Appointment with its patient, service and doctor (no access check: callers authorise). */
export async function loadAppointment(id: string): Promise<AppointmentContext | null> {
  const row = await db.query.appointments.findFirst({
    where: eq(appointments.id, id),
    with: { patient: true, service: true, doctor: true },
  })
  if (!row || !row.patient || !row.service || !row.doctor) return null
  const { patient, service, doctor, ...appt } = row
  return { appt, patient, service, doctor }
}

/** Amount captured online for an appointment (before refunds). */
export async function paidPaiseFor(appointmentId: string): Promise<{ paid: number; refunded: number }> {
  const rows = await db
    .select({ amount_paise: payments.amount_paise, refunded_paise: payments.refunded_paise })
    .from(payments)
    .where(and(eq(payments.appointment_id, appointmentId), inArray(payments.status, ['captured', 'partially_refunded', 'refunded'])))
  return {
    paid: rows.reduce((s, p) => s + p.amount_paise, 0),
    refunded: rows.reduce((s, p) => s + (p.refunded_paise ?? 0), 0),
  }
}

export const msgLocale = (v: string | null | undefined): 'en' | 'hi' => (v === 'hi' ? 'hi' : 'en')

export function clinicContact(clinic: ClinicSettings): ClinicContact {
  const a = clinic.address
  return {
    name: clinic.name,
    phone: clinic.phone,
    whatsapp: clinic.whatsapp,
    email: clinic.email,
    // An online-only practice has no address to give; templates say "Online consultations" instead.
    address: clinic.onlineOnly ? '' : [a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`].filter((s) => s && s.trim()).join(', '),
    mapUrl: clinic.mapUrl,
  }
}

/** Absolute manage URL for a token. */
export function absoluteManageUrl(locale: 'en' | 'hi', token: string): string {
  return `${env.siteUrl}/${locale}/appointment/${token}`
}

/** Plain values for the message builders. Uses a signed token unless the raw one is passed. */
export async function messageInput(
  ctx: AppointmentContext,
  opts: { manageToken?: string | null; clinic?: ClinicSettings; paidPaise?: number } = {},
): Promise<BookingMessageInput> {
  const locale = msgLocale(ctx.appt.locale)
  const clinic = opts.clinic ?? (await getClinicFresh())
  const token = opts.manageToken ?? signedManageToken(ctx.appt.id, ctx.appt.start_at)
  const paid = opts.paidPaise ?? (ctx.appt.payment_mode === 'online' ? (await paidPaiseFor(ctx.appt.id)).paid : 0)
  return {
    locale,
    patientName: ctx.patient.name,
    serviceName: tx(ctx.service.name, locale),
    doctorName: tx(ctx.doctor.name, locale),
    startAt: ctx.appt.start_at,
    endAt: ctx.appt.end_at,
    mode: ctx.appt.mode,
    ref: ctx.appt.ref,
    paymentMode: ctx.appt.payment_mode,
    feePaise: ctx.appt.fee_paise,
    paidPaise: paid,
    manageUrl: absoluteManageUrl(locale, token),
    manageToken: token,
    icsUid: icsUidFor(ctx.appt),
    clinic: clinicContact(clinic),
    siteUrl: env.siteUrl,
  }
}

async function waLanguage(locale: 'en' | 'hi'): Promise<string> {
  return locale === 'hi' ? 'hi' : await whatsappTemplateLang()
}

async function sendWa(to: string, msg: WhatsAppMessage, appointmentId: string | null) {
  return notifyWhatsApp(to, msg.template, msg.params, { appointmentId }, {
    language: await waLanguage(msg.locale),
    ...(msg.buttonUrlSuffix ? { buttonUrlSuffix: msg.buttonUrlSuffix } : {}),
  })
}

export type PatientNoticeKind = 'confirmed' | 'received' | 'rescheduled' | 'reminder24' | 'reminder2' | 'cancelled' | 'feedback'

/** Which "booked" message fits: prepaid/free bookings are "confirmed", pay-at-clinic ones "received". */
export function bookedNoticeKind(ctx: AppointmentContext, paidPaise: number): 'confirmed' | 'received' {
  if (ctx.appt.fee_paise <= 0 || paidPaise > 0) return 'confirmed'
  return ctx.appt.payment_mode === 'at_clinic' ? 'received' : 'confirmed'
}

/** WhatsApp (always), email (when the patient gave one) and the patient app, in the appointment's locale. */
export async function sendPatientNotice(
  kind: PatientNoticeKind,
  ctx: AppointmentContext,
  opts: { manageToken?: string | null; refund?: RefundOutcome } = {},
): Promise<void> {
  // A deleted app account has no contact details left to message.
  if (ctx.patient.deleted_at) return
  await pushToPatient(ctx.patient, kind, { startAt: ctx.appt.start_at, appointmentId: ctx.appt.id })
  // The App Review number belongs to nobody: the reviewer's phone gets the push, nothing else.
  if (isAppReviewPhone(ctx.patient.phone)) return
  const input = await messageInput(ctx, { manageToken: opts.manageToken })
  const feedbackUrl = `${env.siteUrl}/${input.locale}/feedback?a=${encodeURIComponent(ctx.appt.ref)}`
  const bookUrl = `${env.siteUrl}/${input.locale}/book`
  const wa: Record<PatientNoticeKind, () => WhatsAppMessage> = {
    confirmed: () => whatsapp.bookingConfirmed(input),
    received: () => whatsapp.bookingReceived(input),
    rescheduled: () => whatsapp.rescheduled(input),
    reminder24: () => whatsapp.reminder24h(input),
    reminder2: () => whatsapp.reminder2h(input),
    cancelled: () => whatsapp.cancelled(input, opts.refund ?? { paidPaise: 0, refundedPaise: 0 }),
    feedback: () => whatsapp.feedbackRequest(input),
  }
  await sendWa(ctx.patient.phone, wa[kind](), ctx.appt.id)
  if (ctx.patient.email) {
    const emailKind: BookingEmailKind = kind
    const message = bookingEmail(emailKind, input, { refund: opts.refund, feedbackUrl, bookUrl })
    await notifyEmail(ctx.patient.email, `booking_${kind}`, message, { appointmentId: ctx.appt.id })
  }
}

/** Whether an appointment was booked by the App Review account (staff are not alerted to those). */
async function isReviewBooking(appointmentId: string): Promise<boolean> {
  if (!env.appReview.phone) return false
  const [row] = await db
    .select({ phone: patients.phone })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patient_id))
    .where(eq(appointments.id, appointmentId))
  return isAppReviewPhone(row?.phone)
}

/** Front-desk alert on WhatsApp (reception number, else the clinic WhatsApp), email if configured, and the admin app. */
export async function sendStaffAlert(text: string, appointmentId: string | null): Promise<void> {
  if (appointmentId && (await isReviewBooking(appointmentId))) return
  await pushToStaff({ kind: 'booking', body: text, appointmentId })
  const clinic = await getClinicFresh()
  const to = (await receptionWhatsapp()) ?? clinic.whatsapp
  await sendWa(to, whatsapp.staffAlert(text), appointmentId)
  const reception = await receptionEmail()
  if (reception) {
    const adminUrl = `${env.siteUrl}/admin/appointments${appointmentId ? `/${appointmentId}` : ''}`
    await notifyEmail(reception, 'staff_alert', staffAlertEmail(text, adminUrl, clinicContact(clinic), env.siteUrl), {
      appointmentId,
    })
  }
}

/** Create/update the doctor's Google Calendar event and remember its id. Never throws. */
export async function syncCalendar(ctx: AppointmentContext): Promise<void> {
  if (!ctx.doctor.google_calendar_id || isAppReviewPhone(ctx.patient.phone)) return
  try {
    const clinic = await getClinicFresh()
    const eventId = await upsertEvent({
      id: ctx.appt.id,
      ref: ctx.appt.ref,
      startAt: ctx.appt.start_at,
      endAt: ctx.appt.end_at,
      mode: ctx.appt.mode,
      calendarId: ctx.doctor.google_calendar_id,
      googleEventId: ctx.appt.google_event_id,
      patientName: ctx.patient.name,
      patientPhone: ctx.patient.phone,
      serviceName: tx(ctx.service.name, 'en'),
      location: clinicContact(clinic).address,
      adminUrl: `${env.siteUrl}/admin/appointments/${ctx.appt.id}`,
    })
    if (eventId && eventId !== ctx.appt.google_event_id) {
      await db.update(appointments).set({ google_event_id: eventId }).where(eq(appointments.id, ctx.appt.id))
    }
  } catch (err) {
    console.error('[booking] calendar sync failed', ctx.appt.ref, err instanceof Error ? err.message : err)
  }
}

