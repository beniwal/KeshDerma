/**
 * Clinic time helpers. India Standard Time is a fixed UTC+05:30 with no daylight saving,
 * so conversions are exact arithmetic. All storage is UTC (ISO strings, see src/lib/db/time.ts).
 */
export const CLINIC_TZ = 'Asia/Kolkata'
const IST_OFFSET_MIN = 330

/** A calendar date in the clinic's time zone, formatted YYYY-MM-DD. */
export type ISODate = string

/** Convert an IST wall-clock date and time ("2026-11-09", "10:30") to a UTC Date. */
export function istToUtc(date: ISODate, time: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MIN * 60_000)
}

/** IST wall-clock parts for a UTC instant. */
export function utcToIstParts(at: Date): { date: ISODate; time: string; weekday: number; minutes: number } {
  const shifted = new Date(at.getTime() + IST_OFFSET_MIN * 60_000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  const hh = shifted.getUTCHours()
  const mi = shifted.getUTCMinutes()
  return {
    date: `${y}-${mo}-${d}`,
    time: `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`,
    weekday: shifted.getUTCDay(),
    minutes: hh * 60 + mi,
  }
}

/** Today's date in IST. */
export function istToday(now: Date = new Date()): ISODate {
  return utcToIstParts(now).date
}

/** Add days to an ISO date (calendar arithmetic, no time zone involved). */
export function addDays(date: ISODate, days: number): ISODate {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return t.toISOString().slice(0, 10)
}

/** Weekday (0 = Sunday) of an ISO date. */
export function weekdayOf(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Start (inclusive) and end (exclusive) of an IST calendar day, as UTC instants. */
export function istDayRange(date: ISODate): { start: Date; end: Date } {
  return { start: istToUtc(date, '00:00'), end: istToUtc(addDays(date, 1), '00:00') }
}

export function isISODate(v: unknown): v is ISODate {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
}

/** "HH:MM" to minutes since midnight. */
export function hhmmToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** Indian financial year label for an instant, e.g. "2026-27" (April to March, IST). */
export function financialYear(at: Date): string {
  const { date } = utcToIstParts(at)
  const [y, m] = date.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
