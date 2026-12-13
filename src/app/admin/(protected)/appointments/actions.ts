'use server'
import { redirect, forbidden } from 'next/navigation'
import { z } from 'zod'
import { requireRole, type StaffUser } from '@/lib/auth/staff'
import { normalizePhone } from '@/lib/phone'
import { failure, success, str, bool, type ActionState } from '@/lib/admin/action-state'
import {
  APPOINTMENT_OPS,
  cancelAsStaff,
  createStaffBooking,
  isAppointmentVisible,
  rescheduleAsStaff,
  runAppointmentOp,
  saveAppointmentNotes,
  type AppointmentOp,
} from '@/lib/booking/staff-ops'

/** The appointment must exist, and doctors may only touch their own appointments. */
async function assertVisible(user: StaffUser, id: string): Promise<void> {
  if (!(await isAppointmentVisible(user, id))) forbidden()
}

/** Confirm / arrived / completed / no-show / resend confirmation. */
export async function appointmentAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const op = str(fd, 'op')
  if (!(APPOINTMENT_OPS as readonly string[]).includes(op)) return failure('Unknown action.')
  const res = await runAppointmentOp(user, id, op as AppointmentOp, { requestFeedback: fd.get('feedback') !== 'off' })
  return res.ok ? success(res.message) : failure(res.error)
}

/** Staff cancellation. Owners may set the refund percentage; others get the policy refund. */
export async function cancelByStaff(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const raw = str(fd, 'refund_percent')
  let refundPercent: number | undefined
  if (user.role === 'owner' && raw !== '') {
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 100) return failure('Refund must be between 0 and 100%.', { refund_percent: 'Enter 0–100.' })
    refundPercent = Math.round(n)
  }
  const res = await cancelAsStaff(user, id, { reason: str(fd, 'reason'), refundPercent, notify: bool(fd, 'notify') })
  return res.ok ? success(res.message) : failure(res.error)
}

/** Staff reschedule to a slot picked on the detail page. Goes to the new appointment. */
export async function rescheduleByStaff(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  const start = z.iso.datetime().safeParse(str(fd, 'start'))
  if (!start.success) return failure('Pick a new time first.')
  const res = await rescheduleAsStaff(user, id, start.data, bool(fd, 'notify'))
  if (!res.ok) return failure(res.error)
  redirect(`/admin/appointments/${res.appointmentId}?notice=rescheduled`)
}

export async function saveNotes(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('appointments')
  await assertVisible(user, id)
  await saveAppointmentNotes(user, id, str(fd, 'internal_notes'))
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
  const result = await createStaffBooking(user, {
    serviceSlug: v.service,
    mode: v.mode,
    startISO: v.start,
    name: v.name,
    phone,
    email: v.email || null,
    concern: v.concern || null,
    source: v.source,
    locale: v.locale,
    enquiryId: v.enquiry || null,
    notifyPatient: bool(fd, 'notify'),
    arrived: bool(fd, 'arrived'),
  })
  if (!result.ok) return failure(result.error, result.code === 'slot_taken' ? { start: 'Taken' } : undefined)
  redirect(`/admin/appointments/${result.appointmentId}?notice=created`)
}
