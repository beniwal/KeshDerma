/**
 * Slot engine. PURE: no I/O, no clock reads (the caller passes `now`), so it is exhaustively
 * unit-testable and can run on the server for both the public booking page and admin previews.
 *
 * Model
 * - A doctor works weekly *sessions* (availability_rules). Several rows on one weekday = breaks.
 * - Candidate starts step by the rule's `slot_minutes` from the session start.
 * - A start is valid only if its *block* [start, start + duration + buffer) fits inside the session
 *   and overlaps no busy range (existing held/confirmed bookings use the same [start, block_end)
 *   range as the database exclusion constraint, so the engine and the constraint agree).
 * - Time off (holidays, leave) blocks the consultation window [start, start + duration):
 *   the buffer is clean-up time and may run into the doctor's leave.
 * - Lead time, booking horizon and the daily cap apply on top.
 *
 * All dates are IST calendar dates ("YYYY-MM-DD"); instants are UTC ISO strings.
 */
import { addDays, hhmmToMinutes, istToUtc, istToday, weekdayOf, type ISODate } from '@/lib/time'

export type AvailabilityRule = {
  weekday: number // 0 = Sunday
  start_time: string // "HH:MM" or "HH:MM:SS"
  end_time: string
  slot_minutes: number
  active?: boolean
}

export type TimeOffRange = {
  starts_at: string | Date
  ends_at: string | Date
  /** null = whole clinic closed (holiday); otherwise the doctor's own leave. */
  doctor_id?: string | null
  reason?: string | null
}

export type BusyRange = {
  start: string | Date
  end: string | Date
  /** 'appointment' ranges count toward the daily cap; 'calendar' (Google busy) ranges only block. */
  source?: 'appointment' | 'calendar'
}

export type SlotInput = {
  fromDate: ISODate
  days: number
  rules: AvailabilityRule[]
  timeOff: TimeOffRange[]
  busy: BusyRange[]
  serviceDurationMin: number
  bufferMin: number
  leadTimeMin: number
  horizonDays: number
  dailyCap: number | null
  now: Date
}

export type SlotUnavailableReason = 'booked' | 'time_off' | 'lead_time' | 'cap'

export type Slot = {
  /** UTC ISO instant. */
  start: string
  /** IST wall-clock "HH:MM". */
  label: string
  available: boolean
  reason?: SlotUnavailableReason
}

export type ClosedReason = 'closed' | 'holiday' | 'leave' | 'past' | 'beyond_horizon' | 'full'

export type DayAvailability = {
  date: ISODate
  weekday: number
  slots: Slot[]
  /** Set when no slot on this day can be booked. */
  closed?: ClosedReason
  /** Free text from time_off.reason for holidays/leave (e.g. "Diwali"). */
  closedNote?: string | null
  availableCount: number
}

const MIN = 60_000

const toMs = (v: string | Date) => (typeof v === 'string' ? Date.parse(v) : v.getTime())
const pad = (n: number) => String(n).padStart(2, '0')
const minutesToHHMM = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

type Interval = { s: number; e: number }

function overlaps(a: Interval, b: Interval): boolean {
  return a.s < b.e && b.s < a.e
}

/** Merge overlapping/adjacent intervals. */
function union(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((x, y) => x.s - y.s)
  const out: Interval[] = []
  for (const iv of sorted) {
    const last = out[out.length - 1]
    if (last && iv.s <= last.e) last.e = Math.max(last.e, iv.e)
    else out.push({ ...iv })
  }
  return out
}

/** True when the union of `cover` contains [target.s, target.e). */
function covers(cover: Interval[], target: Interval): boolean {
  for (const iv of union(cover)) {
    if (iv.s <= target.s && iv.e >= target.e) return true
  }
  return false
}

/** Number of whole days from `a` to `b` (both ISO dates). */
function dayDiff(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

/** Sessions for a weekday, active only, sorted by start. */
export function sessionsFor(rules: AvailabilityRule[], weekday: number): AvailabilityRule[] {
  return rules
    .filter((r) => r.weekday === weekday && r.active !== false)
    .sort((a, b) => hhmmToMinutes(a.start_time.slice(0, 5)) - hhmmToMinutes(b.start_time.slice(0, 5)))
}

export function generateSlots(input: SlotInput): DayAvailability[] {
  const {
    fromDate,
    days,
    rules,
    timeOff,
    busy,
    serviceDurationMin,
    bufferMin,
    leadTimeMin,
    horizonDays,
    dailyCap,
    now,
  } = input

  const nowMs = now.getTime()
  const earliest = nowMs + leadTimeMin * MIN
  const today = istToday(now)
  const blockMin = serviceDurationMin + bufferMin

  const busyIv = busy.map((b) => ({ s: toMs(b.start), e: toMs(b.end), source: b.source ?? 'appointment' }))
  const offIv = timeOff.map((t) => ({
    s: toMs(t.starts_at),
    e: toMs(t.ends_at),
    clinic: t.doctor_id == null,
    reason: t.reason ?? null,
  }))

  // Count live bookings per IST date for the daily cap.
  const counts = new Map<ISODate, number>()
  for (const b of busyIv) {
    if (b.source !== 'appointment') continue
    const d = istToday(new Date(b.s))
    counts.set(d, (counts.get(d) ?? 0) + 1)
  }

  const out: DayAvailability[] = []
  for (let i = 0; i < Math.max(0, days); i++) {
    const date = addDays(fromDate, i)
    const weekday = weekdayOf(date)
    const day: DayAvailability = { date, weekday, slots: [], availableCount: 0 }
    out.push(day)

    const offset = dayDiff(today, date)
    if (offset < 0) {
      day.closed = 'past'
      continue
    }
    if (offset >= horizonDays) {
      day.closed = 'beyond_horizon'
      continue
    }

    const sessions = sessionsFor(rules, weekday)
    if (sessions.length === 0) {
      day.closed = 'closed'
      continue
    }

    // Whole-day holiday or leave: every session is covered by time off.
    const sessionIv = sessions.map((s) => ({
      s: istToUtc(date, s.start_time.slice(0, 5)).getTime(),
      e: istToUtc(date, s.end_time.slice(0, 5)).getTime(),
    }))
    const clinicOff = offIv.filter((o) => o.clinic)
    if (sessionIv.every((s) => covers(clinicOff, s))) {
      day.closed = 'holiday'
      day.closedNote = clinicOff.find((o) => overlaps(o, sessionIv[0]))?.reason ?? null
      continue
    }
    if (sessionIv.every((s) => covers(offIv, s))) {
      day.closed = 'leave'
      day.closedNote = offIv.find((o) => !o.clinic && sessionIv.some((s) => overlaps(o, s)))?.reason ?? null
      continue
    }

    const capReached = dailyCap != null && (counts.get(date) ?? 0) >= dailyCap
    const seen = new Set<number>()

    for (const session of sessions) {
      const step = Math.max(5, session.slot_minutes)
      const startMin = hhmmToMinutes(session.start_time.slice(0, 5))
      const endMin = hhmmToMinutes(session.end_time.slice(0, 5))
      for (let m = startMin; m + blockMin <= endMin; m += step) {
        const label = minutesToHHMM(m)
        const s = istToUtc(date, label).getTime()
        if (seen.has(s)) continue // overlapping rule rows must not duplicate a start
        seen.add(s)
        const visit: Interval = { s, e: s + serviceDurationMin * MIN }
        const block: Interval = { s, e: s + blockMin * MIN }

        let reason: SlotUnavailableReason | undefined
        if (s < earliest) reason = 'lead_time'
        else if (offIv.some((o) => overlaps(o, visit))) reason = 'time_off'
        else if (busyIv.some((b) => overlaps(b, block))) reason = 'booked'
        else if (capReached) reason = 'cap'

        day.slots.push({ start: new Date(s).toISOString(), label, available: !reason, ...(reason ? { reason } : {}) })
      }
    }

    day.slots.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    day.availableCount = day.slots.filter((s) => s.available).length
    if (day.availableCount === 0) {
      if (day.slots.length === 0) day.closed = 'closed' // sessions too short for this service
      else if (day.slots.every((s) => s.reason === 'lead_time')) day.closed = 'past'
      else if (day.slots.every((s) => s.reason === 'lead_time' || s.reason === 'time_off')) {
        day.closed = day.slots.some((s) => s.reason === 'time_off') ? 'leave' : 'past'
      } else day.closed = 'full'
    }
  }
  return out
}

/** Find a slot by its UTC start instant. */
export function findSlot(days: DayAvailability[], startISO: string): Slot | undefined {
  const t = Date.parse(startISO)
  for (const d of days) {
    const hit = d.slots.find((s) => Date.parse(s.start) === t)
    if (hit) return hit
  }
  return undefined
}

export type DayPart = 'morning' | 'afternoon' | 'evening'

export function dayPartOf(label: string): DayPart {
  const m = hhmmToMinutes(label)
  if (m < 12 * 60) return 'morning'
  if (m < 17 * 60) return 'afternoon'
  return 'evening'
}

/** Group slots into Morning / Afternoon / Evening, keeping only parts that have slots. */
export function groupSlots<T extends { label: string }>(slots: T[]): { part: DayPart; slots: T[] }[] {
  const parts: DayPart[] = ['morning', 'afternoon', 'evening']
  return parts
    .map((part) => ({ part, slots: slots.filter((s) => dayPartOf(s.label) === part) }))
    .filter((g) => g.slots.length > 0)
}

/** Slots a patient should see: bookable ones plus already-taken ones (shown disabled). */
export function visibleSlots(slots: Slot[]): Slot[] {
  return slots.filter((s) => s.available || s.reason === 'booked' || s.reason === 'cap')
}
