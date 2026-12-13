import 'server-only'
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm'
import { db, appointments, enquiries, notification_log, payments } from '@/lib/db'
import { withTx } from '@/lib/db/tx'
import { audit } from '@/lib/audit'
import { doctorScope, type StaffUser } from '@/lib/auth/staff-core'
import { getBookingSettingsFresh } from '@/lib/settings'
import { istToday, type ISODate } from '@/lib/time'
import { bookSlot } from './create'
import { getActiveDoctor, getBookableService, loadAvailability } from './data'
import { cancelAppointment, confirmByStaff, markArrived, markCompleted, markNoShow, rescheduleAppointment, resendConfirmation } from './lifecycle'
import { absoluteManageUrl, loadAppointment, msgLocale, paidPaiseFor, type AppointmentContext } from './notices'
import { isLive, refundAmount, refundPercentFor } from './policy'
import { signedManageToken } from './tokens'

/**
 * What the front desk and doctors do with appointments, shared by the admin panel's server
 * actions and the admin app's API. Callers check the "appointments" permission; these functions
 * apply the doctor scope and return results with staff-facing messages.
 */
type Staff = Pick<StaffUser, 'id' | 'email' | 'role' | 'doctorId'>
const actor = (u: Staff) => ({ id: u.id, email: u.email })
const UUID = /^[0-9a-f-]{36}$/i

/** Whether the appointment exists and this user may see it (doctors: only their own). */
export async function isAppointmentVisible(user: Staff, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false
  const [row] = await db.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, id))
  const scope = doctorScope(user)
  return Boolean(row && (!scope || row.doctor_id === scope.doctorId))
}

/** The appointment with its patient, service and doctor, or null when missing or not visible. */
export async function findVisibleAppointment(user: Staff, id: string): Promise<AppointmentContext | null> {
  if (!UUID.test(id)) return null
  const ctx = await loadAppointment(id)
  const scope = doctorScope(user)
  if (!ctx || (scope && ctx.appt.doctor_id !== scope.doctorId)) return null
  return ctx
}

/** Everything the appointment screen shows. */
export async function getAppointmentDetail(user: Staff, id: string, now = new Date()) {
  const ctx = await findVisibleAppointment(user, id)
  if (!ctx) return null
  const a = ctx.appt
  const scope = doctorScope(user)

  // Visit history: doctors see only the visits they took.
  const history = await db.query.appointments.findMany({
    columns: { id: true, ref: true, start_at: true, status: true },
    with: { service: { columns: { name: true } } },
    where: and(eq(appointments.patient_id, a.patient_id), ne(appointments.id, a.id), scope ? eq(appointments.doctor_id, scope.doctorId) : undefined),
    orderBy: [desc(appointments.start_at)],
    limit: 12,
  })
  const paymentRows = await db
    .select({
      id: payments.id,
      amount_paise: payments.amount_paise,
      refunded_paise: payments.refunded_paise,
      status: payments.status,
      method: payments.method,
      provider: payments.provider,
      paid_at: payments.paid_at,
      created_at: payments.created_at,
    })
    .from(payments)
    .where(eq(payments.appointment_id, a.id))
    .orderBy(asc(payments.created_at))
  const messages = await db
    .select({
      id: notification_log.id,
      channel: notification_log.channel,
      template: notification_log.template,
      status: notification_log.status,
      error: notification_log.error,
      created_at: notification_log.created_at,
      recipient: notification_log.recipient,
    })
    .from(notification_log)
    .where(inArray(notification_log.appointment_id, [a.id, ...(a.rescheduled_from ? [a.rescheduled_from] : [])]))
    .orderBy(desc(notification_log.created_at))
    .limit(40)
  const [moved] = await db
    .select({ id: appointments.id, ref: appointments.ref })
    .from(appointments)
    .where(eq(appointments.rescheduled_from, a.id))
    .limit(1)
  const movedTo = moved ?? null
  const [money, settings] = await Promise.all([paidPaiseFor(a.id), getBookingSettingsFresh()])
  const netPaid = Math.max(0, money.paid - money.refunded)
  const policyPercent = refundPercentFor(a.start_at, now, settings)

  return {
    ...ctx,
    history,
    payments: paymentRows,
    messages,
    movedTo,
    paidPaise: money.paid,
    refundedPaise: money.refunded,
    netPaidPaise: netPaid,
    policyRefundPercent: policyPercent,
    policyRefundPaise: refundAmount(netPaid, policyPercent),
    live: isLive(a, now),
    started: Date.parse(a.start_at) <= now.getTime(),
    /** The patient's own reschedule/cancel link, to share by phone or WhatsApp. */
    patientLink: absoluteManageUrl(msgLocale(a.locale), signedManageToken(a.id, a.start_at)),
  }
}
export type AppointmentDetail = NonNullable<Awaited<ReturnType<typeof getAppointmentDetail>>>

// ----------------------------------------------------------------------------- status changes

export const APPOINTMENT_OPS = ['confirm', 'arrived', 'completed', 'no_show', 'resend'] as const
export type AppointmentOp = (typeof APPOINTMENT_OPS)[number]

const OP_MESSAGES: Record<AppointmentOp, string> = {
  confirm: 'Appointment confirmed. The patient has been notified.',
  arrived: 'Marked as arrived.',
  completed: 'Marked as completed. A feedback request was sent.',
  no_show: 'Marked as no-show.',
  resend: 'Confirmation sent again on WhatsApp (and email if on file).',
}

export type OpResult = { ok: true; message: string } | { ok: false; error: string }

/** Confirm / arrived / completed / no-show / resend confirmation. Check visibility first. */
export async function runAppointmentOp(user: Staff, id: string, op: AppointmentOp, opts: { requestFeedback?: boolean } = {}): Promise<OpResult> {
  const a = actor(user)
  const res =
    op === 'confirm'
      ? await confirmByStaff(id, a)
      : op === 'arrived'
        ? await markArrived(id, a)
        : op === 'completed'
          ? await markCompleted(id, a, { requestFeedback: opts.requestFeedback ?? true })
          : op === 'no_show'
            ? await markNoShow(id, a)
            : await resendConfirmation(id, a)
  if (!res.ok) return res
  const message = op === 'completed' && opts.requestFeedback === false ? 'Marked as completed.' : OP_MESSAGES[op]
  return { ok: true, message }
}

export type StaffCancelResult =
  | { ok: true; message: string; refundedPaise: number; refundPercent: number; refundFailed: boolean }
  | { ok: false; code: 'not_found' | 'not_cancellable'; error: string }

/** Staff cancellation. Only the owner may set the refund percentage; others get the policy refund. */
export async function cancelAsStaff(user: Staff, id: string, input: { reason?: string | null; refundPercent?: number; notify: boolean }): Promise<StaffCancelResult> {
  const reason = (input.reason ?? '').trim().slice(0, 300) || 'Cancelled by the clinic'
  const refundPercent = user.role === 'owner' ? input.refundPercent : undefined
  const res = await cancelAppointment(id, 'staff', reason, actor(user), { refundPercent, notify: input.notify })
  if (!res.ok) {
    return { ok: false, code: res.error, error: res.error === 'not_found' ? 'Appointment not found.' : 'Only held or confirmed appointments can be cancelled.' }
  }
  const refund =
    res.refundedPaise > 0
      ? ` Refund of ₹${(res.refundedPaise / 100).toFixed(2)} (${res.percent}%) initiated.`
      : res.refundFailed
        ? ' The refund could not be started automatically. Please refund from Payments.'
        : ''
  return { ok: true, message: `Appointment cancelled.${refund}`, refundedPaise: res.refundedPaise, refundPercent: res.percent, refundFailed: res.refundFailed }
}

const RESCHEDULE_ERRORS = {
  slot_taken: 'That time was just taken. Pick another.',
  hold_expired: 'The payment hold has expired; this booking can no longer be moved.',
  not_reschedulable: 'Only held or confirmed appointments can be rescheduled.',
  not_found: 'Appointment not found.',
} as const

export type StaffRescheduleResult = { ok: true; appointmentId: string } | { ok: false; code: keyof typeof RESCHEDULE_ERRORS; error: string }

/** Moves the appointment; the result is a new appointment (the old one is kept as cancelled · rescheduled). */
export async function rescheduleAsStaff(user: Staff, id: string, startISO: string, notify: boolean): Promise<StaffRescheduleResult> {
  const res = await rescheduleAppointment(id, startISO, actor(user), { notify })
  if (!res.ok) return { ok: false, code: res.error, error: RESCHEDULE_ERRORS[res.error] }
  return { ok: true, appointmentId: res.appointment.id }
}

/** Internal notes, visible to staff only. */
export async function saveAppointmentNotes(user: Staff, id: string, notes: string): Promise<void> {
  const value = notes.slice(0, 4000) || null
  // Lock the row so the audited "before" is the value this update replaced.
  const before = await withTx(db, async (t) => {
    const [row] = await t.select({ internal_notes: appointments.internal_notes }).from(appointments).where(eq(appointments.id, id)).for('update')
    await t.update(appointments).set({ internal_notes: value }).where(eq(appointments.id, id))
    return row
  })
  await audit(user, 'appointment.notes', 'appointment', id, { before: { internal_notes: before?.internal_notes ?? null }, after: { internal_notes: value } })
}

// ----------------------------------------------------------------------------- walk-in / phone booking

export type StaffBookingInput = {
  serviceSlug: string
  mode: 'in_clinic' | 'video'
  startISO: string
  name: string
  /** E.164, already normalised. */
  phone: string
  email: string | null
  concern: string | null
  source: 'walk_in' | 'phone'
  locale: 'en' | 'hi'
  /** The enquiry this booking answers: it is marked booked and linked. */
  enquiryId: string | null
  notifyPatient: boolean
  /** The patient is at the desk now. */
  arrived: boolean
}

const BOOKING_ERRORS = {
  slot_taken: 'That time is no longer free. Pick another slot.',
  mode_not_offered: 'This service is not offered in that mode.',
  payment_not_allowed: 'Payment mode not allowed.',
  unavailable: 'That service is not available.',
  failed: 'Could not create the booking. Please try again.',
} as const

export type StaffBookingResult = { ok: true; appointmentId: string } | { ok: false; code: keyof typeof BOOKING_ERRORS; error: string }

/** Walk-in or phone booking by the front desk (pay at the clinic). Not for doctors: callers check. */
export async function createStaffBooking(user: Staff, input: StaffBookingInput): Promise<StaffBookingResult> {
  const [service, doctor] = await Promise.all([getBookableService(input.serviceSlug, { includeHidden: true }), getActiveDoctor()])
  if (!service || !doctor) return { ok: false, code: 'unavailable', error: BOOKING_ERRORS.unavailable }

  const result = await bookSlot({
    service,
    doctor,
    startISO: input.startISO,
    mode: input.mode,
    name: input.name,
    phone: input.phone,
    email: input.email,
    concern: input.concern,
    paymentMode: 'at_clinic',
    source: input.source,
    locale: input.locale,
    actor: actor(user),
    notifyPatient: input.notifyPatient,
  })
  if (!result.ok) return { ok: false, code: result.error, error: BOOKING_ERRORS[result.error] }
  const id = result.appointment.id
  if (input.arrived && result.appointment.status === 'confirmed') await markArrived(id, actor(user))

  if (input.enquiryId) {
    const enquiryId = input.enquiryId
    // Lock the enquiry so the audited "before" is the state this update replaced.
    const before = await withTx(db, async (t) => {
      const [row] = await t
        .select({ status: enquiries.status, appointment_id: enquiries.appointment_id })
        .from(enquiries)
        .where(eq(enquiries.id, enquiryId))
        .for('update')
      if (row) await t.update(enquiries).set({ status: 'booked', appointment_id: id }).where(eq(enquiries.id, enquiryId))
      return row
    })
    if (before) {
      await audit(user, 'enquiry.booked', 'enquiry', input.enquiryId, { before, after: { status: 'booked', appointment_id: id } })
    }
  }
  return { ok: true, appointmentId: id }
}

// ----------------------------------------------------------------------------- free times (staff rules)

/** Staff booking rules: starts up to 30 minutes ago, a longer horizon, and no daily cap. */
export async function staffAvailabilityForService(serviceSlug: string, from: ISODate | null, days: number) {
  const [service, doctor] = await Promise.all([getBookableService(serviceSlug, { includeHidden: true }), getActiveDoctor()])
  if (!service || !doctor) return null
  return { service, days: await loadAvailability(doctor, service, from ?? istToday(), days, { staff: true }) }
}

/** Free times to move an appointment to (its own slot doesn't block). */
export async function staffAvailabilityForReschedule(ctx: AppointmentContext, from: ISODate | null, days: number) {
  return loadAvailability(ctx.doctor, ctx.service, from ?? istToday(), days, { staff: true, excludeAppointmentId: ctx.appt.id })
}
