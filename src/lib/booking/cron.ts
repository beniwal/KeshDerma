import 'server-only'
import { env } from '@/lib/env'
import { receptionWhatsapp } from '@/lib/integration-settings'
import { receptionEmail } from '@/lib/email-settings'
import { safeEqual, sha256 } from '@/lib/security/tokens'
import { and, asc, eq, gt, isNull, lte, or } from 'drizzle-orm'
import { db, appointments } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { getBookingSettingsFresh } from '@/lib/settings'
import { getClinicFresh } from '@/lib/settings'
import { notifyEmail, notifyWhatsApp } from '@/lib/notify'
import { pushToStaff } from '@/lib/notify/staff-push'
import { staffAlertEmail, whatsapp } from '@/lib/notify/templates/booking'
import { clinicContact, loadAppointment, sendPatientNotice } from './notices'
import { claimUnfinishedLeads, unfinishedLeadText } from './lead'
import { reminderKindFor, reminderWindows } from './reminders'

/** Cron routes accept `Authorization: Bearer <CRON_SECRET>` only (constant-time compare). */
export function isCronAuthorized(req: Request): boolean {
  const secret = env.cronSecret
  if (!secret) return false
  const header = req.headers.get('authorization') ?? ''
  // Hash both sides so the comparison is constant time regardless of input length.
  return safeEqual(sha256(header), sha256(`Bearer ${secret}`))
}

export function unauthorized(): Response {
  return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Send due reminders once each. Each send first *claims* its column with a conditional update,
 * so overlapping cron runs can never double-send.
 */
export async function runReminders(now: Date = new Date()) {
  const settings = await getBookingSettingsFresh()
  const { long, short } = reminderWindows(settings.reminderHoursBefore)
  const horizonH = Math.max(long ?? 0, short ?? 0)
  const result = { checked: 0, sent24h: 0, sent2h: 0, failed: 0 }
  if (!horizonH) return result
  const due = await db
    .select({
      id: appointments.id,
      start_at: appointments.start_at,
      created_at: appointments.created_at,
      reminder_24h_sent_at: appointments.reminder_24h_sent_at,
      reminder_2h_sent_at: appointments.reminder_2h_sent_at,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.status, 'confirmed'),
        gt(appointments.start_at, iso(now)),
        lte(appointments.start_at, iso(now.getTime() + horizonH * 3_600_000)),
        or(isNull(appointments.reminder_24h_sent_at), isNull(appointments.reminder_2h_sent_at)),
      ),
    )
    .orderBy(asc(appointments.start_at))
    .limit(300)

  for (const a of due) {
    result.checked++
    const kind = reminderKindFor(a, now, settings.reminderHoursBefore)
    if (!kind) continue
    const column = kind === 'long' ? 'reminder_24h_sent_at' : 'reminder_2h_sent_at'
    const patch = kind === 'long' ? { reminder_24h_sent_at: iso(now) } : { reminder_2h_sent_at: iso(now) }
    const claimed = affectedRows(
      await db
        .update(appointments)
        .set(patch)
        .where(and(eq(appointments.id, a.id), eq(appointments.status, 'confirmed'), isNull(appointments[column]))),
    )
    if (!claimed) continue
    try {
      const ctx = await loadAppointment(a.id)
      if (!ctx) continue
      await sendPatientNotice(kind === 'long' ? 'reminder24' : 'reminder2', ctx)
      if (kind === 'long') result.sent24h++
      else result.sent2h++
    } catch (err) {
      result.failed++
      console.error('[reminders] send failed', a.id, err instanceof Error ? err.message : err)
    }
  }
  return result
}

/**
 * Alert the front desk, once each, to online bookings left unfinished: the patient gave their
 * details but did not choose a time, or chose one and did not pay. Every 5 minutes.
 */
export async function runLeadFollowUps(now: Date = new Date()) {
  const leads = await claimUnfinishedLeads(now)
  const result = { alerted: 0, failed: 0 }
  if (!leads.length) return result
  const clinic = await getClinicFresh()
  const to = (await receptionWhatsapp()) ?? clinic.whatsapp
  for (const lead of leads) {
    const text = unfinishedLeadText(lead)
    const adminUrl = `${env.siteUrl}/admin/enquiries/${lead.id}`
    try {
      await pushToStaff({ kind: 'enquiry', title: 'Unfinished booking', body: text, enquiryId: lead.id })
      const wa = whatsapp.staffAlert(text)
      await notifyWhatsApp(to, wa.template, wa.params)
      const reception = await receptionEmail()
      if (reception) {
        await notifyEmail(reception, 'staff_alert', staffAlertEmail(text, adminUrl, clinicContact(clinic), env.siteUrl))
      }
      result.alerted++
    } catch (err) {
      result.failed++
      console.error('[lead-follow-ups] alert failed', lead.id, err instanceof Error ? err.message : err)
    }
  }
  return result
}
