import 'server-only'
import { env } from '@/lib/env'
import { safeEqual, sha256 } from '@/lib/security/tokens'
import { serviceDb } from '@/lib/supabase/clients'
import { getBookingSettingsFresh } from '@/lib/settings'
import { loadAppointment, sendPatientNotice } from './notices'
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
  const db = serviceDb()
  const { data, error } = await db
    .from('appointments')
    .select('id, start_at, created_at, reminder_24h_sent_at, reminder_2h_sent_at')
    .eq('status', 'confirmed')
    .gt('start_at', now.toISOString())
    .lte('start_at', new Date(now.getTime() + horizonH * 3_600_000).toISOString())
    .or('reminder_24h_sent_at.is.null,reminder_2h_sent_at.is.null')
    .order('start_at')
    .limit(300)
  if (error) throw new Error(`reminders: ${error.message}`)

  for (const a of data ?? []) {
    result.checked++
    const kind = reminderKindFor(a, now, settings.reminderHoursBefore)
    if (!kind) continue
    const column = kind === 'long' ? 'reminder_24h_sent_at' : 'reminder_2h_sent_at'
    const patch = kind === 'long' ? { reminder_24h_sent_at: now.toISOString() } : { reminder_2h_sent_at: now.toISOString() }
    const { data: claimed } = await db
      .from('appointments')
      .update(patch)
      .eq('id', a.id)
      .eq('status', 'confirmed')
      .is(column, null)
      .select('id')
      .maybeSingle()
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
