import { describe, expect, it } from 'vitest'
import {
  dayPartOf,
  findSlot,
  generateSlots,
  groupSlots,
  visibleSlots,
  type AvailabilityRule,
  type SlotInput,
} from '@/lib/booking/slots'
import { istToUtc } from '@/lib/time'

// Seed-like week: Monday–Saturday 10:00–13:30 and 17:00–20:00, 20-minute grid.
const RULES: AvailabilityRule[] = [1, 2, 3, 4, 5, 6].flatMap((weekday) => [
  { weekday, start_time: '10:00:00', end_time: '13:30:00', slot_minutes: 20 },
  { weekday, start_time: '17:00:00', end_time: '20:00:00', slot_minutes: 20 },
])

const MONDAY = '2026-11-09'
const SUNDAY = '2026-11-08'
// Saturday 7 Nov 2026, 06:00 IST: far enough ahead that lead time does not touch Monday.
const NOW = new Date('2026-11-07T00:30:00Z')

const at = (date: string, time: string) => istToUtc(date, time).toISOString()

function run(overrides: Partial<SlotInput> = {}) {
  return generateSlots({
    fromDate: MONDAY,
    days: 1,
    rules: RULES,
    timeOff: [],
    busy: [],
    serviceDurationMin: 20,
    bufferMin: 5,
    leadTimeMin: 120,
    horizonDays: 30,
    dailyCap: null,
    now: NOW,
    ...overrides,
  })
}

const labels = (slots: { label: string }[]) => slots.map((s) => s.label)
const availableLabels = (day: { slots: { label: string; available: boolean }[] }) =>
  labels(day.slots.filter((s) => s.available))

describe('generateSlots: weekly sessions', () => {
  it('steps by slot_minutes and keeps the whole block (duration + buffer) inside each session', () => {
    const [day] = run()
    expect(day.closed).toBeUndefined()
    expect(availableLabels(day)).toEqual([
      '10:00', '10:20', '10:40', '11:00', '11:20', '11:40', '12:00', '12:20', '12:40', '13:00',
      '17:00', '17:20', '17:40', '18:00', '18:20', '18:40', '19:00', '19:20',
    ])
    expect(day.availableCount).toBe(18)
  })

  it('emits UTC ISO starts with IST labels', () => {
    const [day] = run()
    expect(day.slots[0]).toEqual({ start: '2026-11-09T04:30:00.000Z', label: '10:00', available: true })
  })

  it('leaves the break between sessions empty', () => {
    const [day] = run()
    expect(day.slots.some((s) => s.label >= '13:30' && s.label < '17:00')).toBe(false)
  })

  it('treats the session end as an exclusive edge: an exact fit is allowed, one minute over is not', () => {
    const exact = run({ bufferMin: 10 }) // 13:00 + 20 + 10 = 13:30
    expect(availableLabels(exact[0])).toContain('13:00')
    const over = run({ bufferMin: 11 }) // 13:00 + 31 > 13:30
    expect(availableLabels(over[0])).not.toContain('13:00')
    expect(availableLabels(over[0]).filter((l) => l < '14:00').at(-1)).toBe('12:40')
  })

  it('closes weekly-off days', () => {
    const [day] = run({ fromDate: SUNDAY })
    expect(day.weekday).toBe(0)
    expect(day.closed).toBe('closed')
    expect(day.slots).toEqual([])
  })

  it('ignores inactive rules and never duplicates a start from overlapping rule rows', () => {
    const rules: AvailabilityRule[] = [
      { weekday: 1, start_time: '10:00', end_time: '11:00', slot_minutes: 20 },
      { weekday: 1, start_time: '10:00', end_time: '11:00', slot_minutes: 20 },
      { weekday: 1, start_time: '17:00', end_time: '18:00', slot_minutes: 20, active: false },
    ]
    const [day] = run({ rules })
    expect(labels(day.slots)).toEqual(['10:00', '10:20'])
  })

  it('closes a day whose sessions are too short for the service', () => {
    const rules: AvailabilityRule[] = [{ weekday: 1, start_time: '10:00', end_time: '10:30', slot_minutes: 20 }]
    const [day] = run({ rules, serviceDurationMin: 40 })
    expect(day.slots).toEqual([])
    expect(day.closed).toBe('closed')
  })

  it('returns one entry per requested day in order', () => {
    const days = run({ days: 7 })
    expect(days.map((d) => d.date)).toEqual([
      '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15',
    ])
    expect(days.map((d) => d.closed ?? 'open')).toEqual(['open', 'open', 'open', 'open', 'open', 'open', 'closed'])
  })
})

describe('generateSlots: buffers and existing bookings', () => {
  it('blocks overlapping starts using [start, block_end) exactly like the exclusion constraint', () => {
    // An existing 20-minute visit at 10:00 with a 5-minute buffer occupies 10:00–10:25.
    const [day] = run({ busy: [{ start: at(MONDAY, '10:00'), end: at(MONDAY, '10:25') }] })
    const byLabel = Object.fromEntries(day.slots.map((s) => [s.label, s]))
    expect(byLabel['10:00']).toMatchObject({ available: false, reason: 'booked' })
    expect(byLabel['10:20']).toMatchObject({ available: false, reason: 'booked' }) // 10:20 < 10:25
    expect(byLabel['10:40'].available).toBe(true)
  })

  it('allows a start that touches the end of a busy range (half-open intervals)', () => {
    const [day] = run({ busy: [{ start: at(MONDAY, '10:00'), end: at(MONDAY, '10:20') }] })
    expect(day.slots.find((s) => s.label === '10:20')?.available).toBe(true)
  })

  it('applies the buffer of the new booking against a later existing booking', () => {
    // Existing booking at 10:40. A 10:20 start would run (with buffer) until 10:45.
    const [day] = run({ busy: [{ start: at(MONDAY, '10:40'), end: at(MONDAY, '11:05') }] })
    expect(day.slots.find((s) => s.label === '10:20')?.reason).toBe('booked')
    expect(day.slots.find((s) => s.label === '10:00')?.available).toBe(true)
  })

  it('a zero buffer lets back-to-back slots coexist', () => {
    const [day] = run({ bufferMin: 0, busy: [{ start: at(MONDAY, '10:00'), end: at(MONDAY, '10:20') }] })
    expect(day.slots.find((s) => s.label === '10:20')?.available).toBe(true)
  })

  it('handles a 40-minute service on a 20-minute grid', () => {
    const [day] = run({ serviceDurationMin: 40 })
    const open = availableLabels(day)
    // Block = 45 min: last morning start 12:40 (ends 13:25), last evening start 19:00 (ends 19:45).
    expect(open.filter((l) => l < '14:00').at(-1)).toBe('12:40')
    expect(open.at(-1)).toBe('19:00')
    expect(open).toContain('10:20') // starts still step by 20 minutes

    // A booked 10:20–10:45 range blocks both neighbours of a 45-minute block.
    const [busyDay] = run({ serviceDurationMin: 40, busy: [{ start: at(MONDAY, '10:20'), end: at(MONDAY, '10:45') }] })
    const r = Object.fromEntries(busyDay.slots.map((s) => [s.label, s.reason ?? 'ok']))
    expect(r['10:00']).toBe('booked')
    expect(r['10:20']).toBe('booked')
    expect(r['10:40']).toBe('booked')
    expect(r['11:00']).toBe('ok')
  })

  it('marks the day full when every start is taken', () => {
    const busy = [{ start: at(MONDAY, '09:00'), end: at(MONDAY, '21:00') }]
    const [day] = run({ busy })
    expect(day.availableCount).toBe(0)
    expect(day.closed).toBe('full')
  })
})

describe('generateSlots: Google Calendar busy', () => {
  it('blocks slots that overlap an external busy range', () => {
    const [day] = run({ busy: [{ start: at(MONDAY, '17:10'), end: at(MONDAY, '17:30'), source: 'calendar' }] })
    const r = Object.fromEntries(day.slots.map((s) => [s.label, s.reason ?? 'ok']))
    expect(r['17:00']).toBe('booked')
    expect(r['17:20']).toBe('booked')
    expect(r['17:40']).toBe('ok')
  })

  it('does not count external busy ranges toward the daily cap', () => {
    const busy = [
      { start: at(MONDAY, '10:00'), end: at(MONDAY, '10:25'), source: 'calendar' as const },
      { start: at(MONDAY, '11:00'), end: at(MONDAY, '11:25'), source: 'calendar' as const },
    ]
    const [day] = run({ busy, dailyCap: 1 })
    expect(day.closed).toBeUndefined()
    expect(day.availableCount).toBeGreaterThan(0)
  })
})

describe('generateSlots: holidays and leave', () => {
  it('closes the whole clinic for a clinic-wide holiday and carries its reason', () => {
    const [day] = run({
      timeOff: [{ starts_at: at(MONDAY, '00:00'), ends_at: at('2026-11-10', '00:00'), doctor_id: null, reason: 'Diwali' }],
    })
    expect(day.closed).toBe('holiday')
    expect(day.closedNote).toBe('Diwali')
    expect(day.slots).toEqual([])
  })

  it('closes the day for the doctor’s full-day leave', () => {
    const [day] = run({
      timeOff: [{ starts_at: at(MONDAY, '09:00'), ends_at: at(MONDAY, '21:00'), doctor_id: 'doc', reason: 'Conference' }],
    })
    expect(day.closed).toBe('leave')
    expect(day.closedNote).toBe('Conference')
  })

  it('treats a multi-day range as closing every day it covers', () => {
    const days = run({
      days: 3,
      timeOff: [{ starts_at: at(MONDAY, '00:00'), ends_at: at('2026-11-11', '00:00'), doctor_id: null }],
    })
    expect(days.map((d) => d.closed ?? 'open')).toEqual(['holiday', 'holiday', 'open'])
  })

  it('closes the day when holiday and leave together cover all sessions', () => {
    const [day] = run({
      timeOff: [
        { starts_at: at(MONDAY, '10:00'), ends_at: at(MONDAY, '13:30'), doctor_id: null },
        { starts_at: at(MONDAY, '17:00'), ends_at: at(MONDAY, '20:00'), doctor_id: 'doc' },
      ],
    })
    expect(day.closed).toBe('leave')
  })

  it('blocks only the overlapped consultation window for part-day leave', () => {
    const [day] = run({
      timeOff: [{ starts_at: at(MONDAY, '10:00'), ends_at: at(MONDAY, '12:00'), doctor_id: 'doc' }],
    })
    const r = Object.fromEntries(day.slots.map((s) => [s.label, s.reason ?? 'ok']))
    expect(r['10:00']).toBe('time_off')
    expect(r['11:40']).toBe('time_off') // 11:40–12:00 overlaps
    expect(r['12:00']).toBe('ok')
    expect(day.closed).toBeUndefined()
  })

  it('lets the buffer run into leave that starts right after a visit', () => {
    const [day] = run({
      timeOff: [{ starts_at: at(MONDAY, '12:40'), ends_at: at(MONDAY, '13:30'), doctor_id: 'doc' }],
    })
    const r = Object.fromEntries(day.slots.map((s) => [s.label, s.reason ?? 'ok']))
    expect(r['12:20']).toBe('ok') // visit 12:20–12:40, buffer overlaps leave: allowed
    expect(r['12:40']).toBe('time_off')
  })

  it('hides time-off and lead-time slots from patients but keeps booked ones visible', () => {
    const [day] = run({
      now: istToUtc(MONDAY, '08:30'),
      timeOff: [{ starts_at: at(MONDAY, '12:00'), ends_at: at(MONDAY, '13:30'), doctor_id: 'doc' }],
      busy: [{ start: at(MONDAY, '11:20'), end: at(MONDAY, '11:45') }],
    })
    const shown = visibleSlots(day.slots)
    expect(shown.some((s) => s.reason === 'time_off' || s.reason === 'lead_time')).toBe(false)
    expect(shown.find((s) => s.label === '11:20')?.reason).toBe('booked')
  })
})

describe('generateSlots: lead time, horizon and daily cap', () => {
  it('rejects starts inside the lead time', () => {
    const [day] = run({ now: istToUtc(MONDAY, '09:00') }) // earliest = 11:00
    const r = Object.fromEntries(day.slots.map((s) => [s.label, s.reason ?? 'ok']))
    expect(r['10:40']).toBe('lead_time')
    expect(r['11:00']).toBe('ok')
  })

  it('marks today as past once every remaining start is inside the lead time', () => {
    const [day] = run({ now: istToUtc(MONDAY, '18:30') })
    expect(day.closed).toBe('past')
    expect(day.availableCount).toBe(0)
  })

  it('marks dates before today as past', () => {
    const [day] = run({ fromDate: '2026-11-06' })
    expect(day.closed).toBe('past')
  })

  it('stops at the booking horizon (today + horizonDays - 1 is the last bookable date)', () => {
    // NOW is Saturday 7 Nov; with a 3-day horizon the last bookable date is Monday 9 Nov.
    const days = run({ fromDate: '2026-11-07', days: 4, horizonDays: 3 })
    expect(days.map((d) => d.closed ?? 'open')).toEqual(['open', 'closed', 'open', 'beyond_horizon'])
  })

  it('applies the daily cap to held + confirmed bookings of that IST day', () => {
    const busy = [
      { start: at(MONDAY, '10:00'), end: at(MONDAY, '10:25') },
      { start: at(MONDAY, '17:00'), end: at(MONDAY, '17:25') },
    ]
    const [capped] = run({ busy, dailyCap: 2 })
    expect(capped.availableCount).toBe(0)
    expect(capped.closed).toBe('full')
    expect(capped.slots.find((s) => s.label === '12:00')?.reason).toBe('cap')

    const [open] = run({ busy, dailyCap: 3 })
    expect(open.availableCount).toBeGreaterThan(0)
  })

  it('counts bookings on other days separately for the cap', () => {
    const busy = [{ start: at('2026-11-10', '10:00'), end: at('2026-11-10', '10:25') }]
    const [monday, tuesday] = run({ days: 2, busy, dailyCap: 1 })
    expect(monday.availableCount).toBe(18)
    expect(tuesday.closed).toBe('full')
  })
})

describe('generateSlots: IST midnight edge', () => {
  it('uses the IST date, not the UTC date, for "today"', () => {
    // 23:59 IST on Sunday 8 Nov is 18:29 UTC on the 8th: Monday is tomorrow, fully bookable.
    const lateSunday = new Date('2026-11-08T18:29:00Z')
    const [sun, mon] = run({ fromDate: SUNDAY, days: 2, now: lateSunday })
    expect(sun.closed).toBe('closed')
    expect(mon.availableCount).toBe(18)

    // 00:01 IST on Monday is still the 8th in UTC, but Sunday is now in the past.
    const justAfter = new Date('2026-11-08T18:31:00Z')
    const [sun2, mon2] = run({ fromDate: SUNDAY, days: 2, now: justAfter })
    expect(sun2.closed).toBe('past')
    expect(mon2.availableCount).toBe(18)
  })

  it('maps a booking stored on the previous UTC date to its IST day for the cap', () => {
    // 00:30 IST on Tuesday 10 Nov = 19:00 UTC on Monday 9 Nov.
    const busy = [{ start: '2026-11-09T19:00:00.000Z', end: '2026-11-09T19:25:00.000Z' }]
    const [monday, tuesday] = run({ days: 2, busy, dailyCap: 1 })
    expect(monday.closed).toBeUndefined()
    expect(tuesday.closed).toBe('full')
  })

  it('handles a holiday expressed as exact IST midnights in UTC', () => {
    const [day] = run({
      timeOff: [{ starts_at: '2026-11-08T18:30:00.000Z', ends_at: '2026-11-09T18:30:00.000Z', doctor_id: null }],
    })
    expect(day.closed).toBe('holiday')
  })
})

describe('helpers', () => {
  it('groups slots into morning, afternoon and evening', () => {
    expect(dayPartOf('11:59')).toBe('morning')
    expect(dayPartOf('12:00')).toBe('afternoon')
    expect(dayPartOf('16:59')).toBe('afternoon')
    expect(dayPartOf('17:00')).toBe('evening')
    const [day] = run()
    const groups = groupSlots(day.slots)
    expect(groups.map((g) => g.part)).toEqual(['morning', 'afternoon', 'evening'])
    expect(groups[1].slots.map((s) => s.label)).toEqual(['12:00', '12:20', '12:40', '13:00'])
  })

  it('finds a slot by its UTC start', () => {
    const days = run({ days: 2 })
    expect(findSlot(days, '2026-11-10T04:50:00.000Z')?.label).toBe('10:20')
    expect(findSlot(days, '2026-11-10T04:51:00.000Z')).toBeUndefined()
  })
})
