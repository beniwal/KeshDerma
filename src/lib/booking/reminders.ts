/**
 * Reminder selection (pure). Two reminders at most per appointment:
 *  - "long"  (template reminder_24h, column reminder_24h_sent_at) at max(reminderHoursBefore)
 *  - "short" (template reminder_2h,  column reminder_2h_sent_at)  at min(reminderHoursBefore)
 * A reminder goes only to bookings that already existed when its window opened, so a patient who
 * books 5 hours ahead gets the confirmation and the short reminder, not a redundant "24h" one.
 */

export type ReminderKind = 'long' | 'short'

export type ReminderCandidate = {
  start_at: string
  created_at: string
  reminder_24h_sent_at: string | null
  reminder_2h_sent_at: string | null
}

const HOUR = 3_600_000

export function reminderWindows(hours: number[]): { long: number | null; short: number | null } {
  const valid = [...new Set(hours.filter((h) => Number.isFinite(h) && h > 0))].sort((a, b) => b - a)
  if (valid.length === 0) return { long: null, short: null }
  if (valid.length === 1) return valid[0] >= 6 ? { long: valid[0], short: null } : { long: null, short: valid[0] }
  return { long: valid[0], short: valid[valid.length - 1] }
}

export function reminderKindFor(a: ReminderCandidate, now: Date, hours: number[]): ReminderKind | null {
  const { long, short } = reminderWindows(hours)
  const start = Date.parse(a.start_at)
  const created = Date.parse(a.created_at)
  const until = start - now.getTime()
  if (until <= 0) return null
  if (short != null && until <= short * HOUR) {
    return !a.reminder_2h_sent_at && created <= start - short * HOUR ? 'short' : null
  }
  if (long != null && until <= long * HOUR) {
    return !a.reminder_24h_sent_at && created <= start - long * HOUR ? 'long' : null
  }
  return null
}
