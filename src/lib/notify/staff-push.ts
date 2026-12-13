import 'server-only'
import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm'
import { db, app_sessions, appointments } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { can, needsMfa, type Permission } from '@/lib/auth/staff-core'
import { sessionEndReason, staffForSession } from '@/lib/auth/app-sessions'
import { STAFF_PUSH_KINDS } from '@/lib/api/v1/contract/auth'
import { sendPush } from './push'

/**
 * Staff alerts on the admin app, alongside the WhatsApp/email alerts to reception. Each kind goes
 * to the roles that can act on it; doctors get only their own appointments' alerts. Staff can turn
 * kinds off per phone (app_sessions.push_prefs).
 */
export type StaffPushKind = (typeof STAFF_PUSH_KINDS)[number]

const PERMISSION: Record<StaffPushKind, Permission> = {
  booking: 'appointments',
  payment: 'payments',
  payment_issue: 'paymentsEdit',
  enquiry: 'enquiries',
  feedback: 'feedback',
}

const TITLE: Record<StaffPushKind, string> = {
  booking: 'Appointments',
  payment: 'Payment received',
  payment_issue: 'Payment needs attention',
  enquiry: 'New call-back request',
  feedback: 'Feedback',
}

export type StaffPushEvent = {
  kind: StaffPushKind
  body: string
  title?: string
  appointmentId?: string | null
  paymentId?: string | null
  enquiryId?: string | null
}

/** Sends the alert to every staff phone that should get it. Never throws. */
export async function pushToStaff(event: StaffPushEvent): Promise<void> {
  try {
    const sessions = await db
      .select()
      .from(app_sessions)
      .where(and(eq(app_sessions.subject_type, 'staff'), isNull(app_sessions.revoked_at), isNotNull(app_sessions.push_token), eq(app_sessions.push_enabled, true), gt(app_sessions.expires_at, iso())))
    if (!sessions.length) return
    const [appointment] = event.appointmentId
      ? await db.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, event.appointmentId))
      : []
    const doctorId = appointment?.doctor_id ?? null

    const data: Record<string, string> = { kind: event.kind }
    if (event.appointmentId) data.appointment_id = event.appointmentId
    if (event.paymentId) data.payment_id = event.paymentId
    if (event.enquiryId) data.enquiry_id = event.enquiryId

    // A phone that signed in before two-factor was required (or reset) gets "mfa_required" from
    // every API call; it must not keep receiving patient names and times on its lock screen either.
    const recipients = await Promise.all(
      sessions.map(async (s) => {
        const user = await staffForSession(s)
        return { s, user: user && !(await needsMfa(user)) ? user : null }
      }),
    )
    const messages = recipients.flatMap(({ s, user }) => {
      if (sessionEndReason(s) || s.push_prefs?.[event.kind] === false) return []
      if (!user || !can(user, PERMISSION[event.kind])) return []
      // Doctors hear only about their own appointments.
      if (user.role === 'doctor' && (!doctorId || doctorId !== user.doctorId)) return []
      return [
        {
          sessionId: s.id,
          token: s.push_token!,
          recipient: user.email,
          template: `staff_${event.kind}`,
          title: event.title ?? TITLE[event.kind],
          // Lock screens show this: drop phone numbers, keep names and times.
          body: event.body.replace(/\s*\(\+\d{8,15}\)/g, '').slice(0, 178),
          data,
          appointmentId: event.appointmentId ?? null,
          paymentId: event.paymentId ?? null,
        },
      ]
    })
    if (messages.length) await sendPush(messages)
  } catch (err) {
    console.error('[push] staff alert failed', err instanceof Error ? err.message : err)
  }
}
