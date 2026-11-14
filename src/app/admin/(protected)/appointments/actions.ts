'use server'
import { redirect, forbidden } from 'next/navigation'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { requireRole, doctorScope, type StaffUser } from '@/lib/auth/staff'
import { db, appointments, enquiries } from '@/lib/db'
import { audit } from '@/lib/audit'
import { normalizePhone } from '@/lib/phone'
import { failure, success, str, bool, type ActionState } from '@/lib/admin/action-state'
import { getActiveDoctor, getBookableService } from '@/lib/booking/data'
import { bookSlot } from '@/lib/booking/create'
import {
  cancelAppointment,
  confirmByStaff,
  markArrived,
  markCompleted,
  markNoShow,
  rescheduleAppointment,
  resendConfirmation,
} from '@/lib/booking/lifecycle'

const actor = (u: StaffUser) => ({ id: u.id, email: u.email })

/** The appointment must exist, and doctors may only touch their own appointments. */
async function assertVisible(user: StaffUser, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) forbidden()
  const row = db.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, id)).get()
  const scope = doctorScope(user)
  if (!row || (scope && row.doctor_id !== scope.doctorId)) forbidden()
}

/** Confirm / arrived / completed / no-show / resend confirmation. */
export async function appointmentAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const op = str(fd, 'op')
  const a = actor(user)
  const res =
    op === 'confirm'
      ? await confirmByStaff(id, a)
      : op === 'arrived'
        ? await markArrived(id, a)
        : op === 'completed'
          ? await markCompleted(id, a, { requestFeedback: fd.get('feedback') !== 'off' })
          : op === 'no_show'
            ? await markNoShow(id, a)
            : op === 'resend'
              ? await resendConfirmation(id, a)
              : { ok: false as const, error: 'Unknown action.' }
  if (!res.ok) return failure(res.error)
  const messages: Record<string, string> = {
    confirm: 'Appointment confirmed. The patient has been notified.',
    arrived: 'Marked as arrived.',
    completed: 'Marked as completed. A feedback request was sent.',
    no_show: 'Marked as no-show.',
    resend: 'Confirmation sent again on WhatsApp (and email if on file).',
  }
  return success(messages[op])
}

/** Staff cancellation. Owners may set the refund percentage; others get the policy refund. */
export async function cancelByStaff(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const reason = str(fd, 'reason').slice(0, 300) || 'Cancelled by the clinic'
  const raw = str(fd, 'refund_percent')
  let refundPercent: number | undefined
  if (user.role === 'owner' && raw !== '') {
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 100) return failure('Refund must be between 0 and 100%.', { refund_percent: 'Enter 0–100.' })
    refundPercent = Math.round(n)
  }
  const res = await cancelAppointment(id, 'staff', reason, actor(user), { refundPercent, notify: bool(fd, 'notify') })
  if (!res.ok) return failure(res.error === 'not_found' ? 'Appointment not found.' : 'Only held or confirmed appointments can be cancelled.')
  const refund = res.refundedPaise > 0 ? ` Refund of ₹${(res.refundedPaise / 100).toFixed(2)} (${res.percent}%) initiated.` : res.refundFailed ? ' The refund could not be started automatically. Please refund from Payments.' : ''
  return success(`Appointment cancelled.${refund}`)
}

/** Staff reschedule to a slot picked on the detail page. Goes to the new appointment. */
export async function rescheduleByStaff(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const start = z.iso.datetime().safeParse(str(fd, 'start'))
  if (!start.success) return failure('Pick a new time first.')
  const res = await rescheduleAppointment(id, start.data, actor(user), { notify: bool(fd, 'notify') })
  if (!res.ok) {
    const msg = {
      slot_taken: 'That time was just taken. Pick another.',
      hold_expired: 'The payment hold has expired; this booking can no longer be moved.',
      not_reschedulable: 'Only held or confirmed appointments can be rescheduled.',
      not_found: 'Appointment not found.',
    }[res.error]
    return failure(msg)
  }
  redirect(`/admin/appointments/${res.appointment.id}?notice=rescheduled`)
}

export async function saveNotes(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const notes = str(fd, 'internal_notes').slice(0, 4000)
  const before = db.select({ internal_notes: appointments.internal_notes }).from(appointments).where(eq(appointments.id, id)).get()
  db.update(appointments).set({ internal_notes: notes || null }).where(eq(appointments.id, id)).run()
  await audit(user, 'appointment.notes', 'appointment', id, { before: { internal_notes: before?.internal_notes ?? null }, after: { internal_notes: notes || null } })
  return success('Notes saved.')
}

const walkInSchema = z.object({
  service: z.string().regex(/^[a-z0-9-]{1,80}$/, 'Choose a service.'),
  mode: z.enum(['in_clinic', 'video']),
  start: z.iso.datetime({ message: 'Pick a time.' }),
  name: z.string().min(2, 'Enter the patient name.').max(80),
  phone: z.string().min(6, 'Enter a mobile number.').max(24),
  email: z.union([z.literal(''), z.email('Invalid email.').max(120)]),
  concern: z.string().max(1000),
  source: z.enum(['walk_in', 'phone']),
  locale: z.enum(['en', 'hi']),
  enquiry: z.union([z.literal(''), z.uuid()]),
})

/** Walk-in or phone booking by the front desk (pay at the clinic). */
export async function createWalkIn(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  if (user.role === 'doctor') forbidden()
  const parsed = walkInSchema.safeParse({
    service: str(fd, 'service'),
    mode: str(fd, 'mode') || 'in_clinic',
    start: str(fd, 'start'),
    name: str(fd, 'name'),
    phone: str(fd, 'phone'),
    email: str(fd, 'email'),
    concern: str(fd, 'concern'),
    source: str(fd, 'source') || 'walk_in',
    locale: str(fd, 'locale') || 'en',
    enquiry: str(fd, 'enquiry'),
  })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message
    return failure('Please correct the highlighted fields.', fieldErrors)
  }
  const v = parsed.data
  const phone = normalizePhone(v.phone)
  if (!phone) return failure('Enter a valid mobile number.', { phone: 'Use a 10-digit Indian mobile or +country code.' })
  const [service, doctor] = await Promise.all([getBookableService(v.service, { includeHidden: true }), getActiveDoctor()])
  if (!service || !doctor) return failure('That service is not available.')

  const result = await bookSlot({
    service,
    doctor,
    startISO: v.start,
    mode: v.mode,
    name: v.name,
    phone,
    email: v.email || null,
    concern: v.concern || null,
    paymentMode: 'at_clinic',
    source: v.source,
    locale: v.locale,
    actor: actor(user),
    notifyPatient: bool(fd, 'notify'),
  })
  if (!result.ok) {
    const msg = {
      slot_taken: 'That time is no longer free. Pick another slot.',
      mode_not_offered: 'This service is not offered in that mode.',
      payment_not_allowed: 'Payment mode not allowed.',
      unavailable: 'Service or doctor unavailable.',
      failed: 'Could not create the booking. Please try again.',
    }[result.error]
    return failure(msg, result.error === 'slot_taken' ? { start: 'Taken' } : undefined)
  }
  const id = result.appointment.id
  if (bool(fd, 'arrived') && result.appointment.status === 'confirmed') await markArrived(id, actor(user))

  if (v.enquiry) {
    const before = db
      .select({ status: enquiries.status, appointment_id: enquiries.appointment_id })
      .from(enquiries)
      .where(eq(enquiries.id, v.enquiry))
      .get()
    if (before) {
      db.update(enquiries).set({ status: 'booked', appointment_id: id }).where(eq(enquiries.id, v.enquiry)).run()
      await audit(user, 'enquiry.booked', 'enquiry', v.enquiry, { before, after: { status: 'booked', appointment_id: id } })
    }
  }
  redirect(`/admin/appointments/${id}?notice=created`)
}
