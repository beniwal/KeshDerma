import 'server-only'
import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm'
import { db, app_sessions } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { formatDate } from '@/lib/format'
import { sendPush } from './push'

/**
 * Appointment and payment updates on the patient app, alongside WhatsApp and email. Lock screens
 * show these, so they carry the clinic, the day and the time, never the service or a concern.
 */
export type PatientPushKind = 'confirmed' | 'received' | 'rescheduled' | 'reminder24' | 'reminder2' | 'cancelled' | 'feedback' | 'payment_received' | 'refund'

type Text = { title: string; body: (when: string) => string }

const TEXT: Record<'en' | 'hi', Record<PatientPushKind, Text>> = {
  en: {
    confirmed: { title: 'Appointment confirmed', body: (w) => `KeshDerma Clinic, ${w}.` },
    received: { title: 'Appointment booked', body: (w) => `KeshDerma Clinic, ${w}. A payment link will follow.` },
    rescheduled: { title: 'Appointment moved', body: (w) => `Your new time: ${w}.` },
    reminder24: { title: 'Appointment tomorrow', body: (w) => `KeshDerma Clinic, ${w}.` },
    reminder2: { title: 'Appointment soon', body: (w) => `KeshDerma Clinic, ${w}.` },
    cancelled: { title: 'Appointment cancelled', body: (w) => `Your appointment on ${w} was cancelled.` },
    feedback: { title: 'How was your consultation?', body: () => 'Tell KeshDerma Clinic how it went.' },
    payment_received: { title: 'Payment received', body: () => 'Your receipt is in the app.' },
    refund: { title: 'Refund started', body: () => 'Details are in the app.' },
  },
  hi: {
    confirmed: { title: 'अपॉइंटमेंट पक्का', body: (w) => `केशडर्मा क्लिनिक, ${w}.` },
    received: { title: 'अपॉइंटमेंट बुक हुआ', body: (w) => `केशडर्मा क्लिनिक, ${w}. भुगतान लिंक भेजा जाएगा.` },
    rescheduled: { title: 'अपॉइंटमेंट का समय बदला', body: (w) => `नया समय: ${w}.` },
    reminder24: { title: 'कल आपका अपॉइंटमेंट है', body: (w) => `केशडर्मा क्लिनिक, ${w}.` },
    reminder2: { title: 'अपॉइंटमेंट जल्द', body: (w) => `केशडर्मा क्लिनिक, ${w}.` },
    cancelled: { title: 'अपॉइंटमेंट रद्द', body: (w) => `${w} का अपॉइंटमेंट रद्द हुआ.` },
    feedback: { title: 'आपका परामर्श कैसा रहा?', body: () => 'केशडर्मा क्लिनिक को बताएँ.' },
    payment_received: { title: 'भुगतान मिला', body: () => 'रसीद ऐप में है.' },
    refund: { title: 'रिफ़ंड शुरू हुआ', body: () => 'जानकारी ऐप में है.' },
  },
}

/** Sends the update to the patient's signed-in phones. Never throws. */
export async function pushToPatient(
  patient: { id: string; locale: string; deleted_at?: string | null },
  kind: PatientPushKind,
  opts: { startAt?: string; appointmentId?: string | null; paymentId?: string | null } = {},
): Promise<void> {
  if (patient.deleted_at) return
  try {
    const sessions = db
      .select({ id: app_sessions.id, push_token: app_sessions.push_token })
      .from(app_sessions)
      .where(
        and(
          eq(app_sessions.patient_id, patient.id),
          isNull(app_sessions.revoked_at),
          isNotNull(app_sessions.push_token),
          eq(app_sessions.push_enabled, true),
          gt(app_sessions.expires_at, iso()),
        ),
      )
      .all()
    if (!sessions.length) return
    const locale = patient.locale === 'hi' ? 'hi' : 'en'
    const text = TEXT[locale][kind]
    const when = opts.startAt ? `${formatDate(opts.startAt, 'dayMonth', locale)}, ${formatDate(opts.startAt, 'time', locale)}` : ''
    const data: Record<string, string> = { kind }
    if (opts.appointmentId) data.appointment_id = opts.appointmentId
    await sendPush(
      sessions.map((s) => ({
        sessionId: s.id,
        token: s.push_token!,
        recipient: `patient:${patient.id}`,
        template: `patient_${kind}`,
        title: text.title,
        body: text.body(when),
        data,
        appointmentId: opts.appointmentId ?? null,
        paymentId: opts.paymentId ?? null,
      })),
    )
  } catch (err) {
    console.error('[push] patient update failed', err instanceof Error ? err.message : err)
  }
}
