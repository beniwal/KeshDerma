import { describe, expect, it } from 'vitest'
import { allowedPaymentModes, canPatientCancel, canPatientReschedule, isHoldExpired, isLive, refundAmount, refundPercentFor } from '@/lib/booking/policy'
import { reminderKindFor, reminderWindows } from '@/lib/booking/reminders'

const settings = { holdMinutes: 10, cancelCutoffHours: 4, rescheduleCutoffHours: 4, fullRefundBeforeHours: 24, lateCancelRefundPercent: 50, reminderHoursBefore: [24, 2] }
const START = '2026-11-10T04:30:00.000Z'
const hoursBefore = (h: number) => new Date(Date.parse(START) - h * 3_600_000)

describe('cancellation and refund policy', () => {
  it('refunds 100% at or beyond fullRefundBeforeHours, else the late percentage', () => {
    expect(refundPercentFor(START, hoursBefore(24), settings)).toBe(100)
    expect(refundPercentFor(START, hoursBefore(23.9), settings)).toBe(50)
  })
  it('allows online cancel/reschedule until the cutoff', () => {
    const appt = { status: 'confirmed', start_at: START }
    expect(canPatientCancel(appt, hoursBefore(4), settings)).toBe(true)
    expect(canPatientCancel(appt, hoursBefore(3.9), settings)).toBe(false)
    expect(canPatientReschedule(appt, hoursBefore(5), settings)).toBe(true)
    expect(canPatientReschedule({ ...appt, status: 'cancelled' }, hoursBefore(48), settings)).toBe(false)
  })
  it('treats an expired hold as not live', () => {
    const now = new Date('2026-11-08T00:00:00Z')
    const held = { status: 'held', start_at: START, hold_expires_at: '2026-11-07T23:59:00Z' }
    expect(isHoldExpired(held, now)).toBe(true)
    expect(isLive(held, now)).toBe(false)
    expect(isLive({ ...held, hold_expires_at: '2026-11-08T00:05:00Z' }, now)).toBe(true)
  })
  it('rounds refunds down to the paisa and clamps the percentage', () => {
    expect(refundAmount(50001, 50)).toBe(25000)
    expect(refundAmount(50000, 150)).toBe(50000)
    expect(refundAmount(50000, -5)).toBe(0)
  })
})

describe('allowed payment modes', () => {
  const svc = (payment_options: string, fee_paise = 50000) => ({ payment_options, fee_paise })
  it('follows the service setting', () => {
    expect(allowedPaymentModes(svc('both'), 'in_clinic')).toEqual(['online', 'at_clinic'])
    expect(allowedPaymentModes(svc('online'), 'in_clinic')).toEqual(['online'])
    expect(allowedPaymentModes(svc('at_clinic'), 'in_clinic')).toEqual(['at_clinic'])
  })
  it('offers pay-later (a payment link) for video when the service allows both', () => {
    expect(allowedPaymentModes(svc('both'), 'video')).toEqual(['online', 'at_clinic'])
    expect(allowedPaymentModes(svc('at_clinic'), 'video')).toEqual(['at_clinic'])
  })
  it('needs no payment for free services', () => {
    expect(allowedPaymentModes(svc('online', 0), 'video')).toEqual(['at_clinic'])
  })
})

describe('reminder selection', () => {
  const appt = (createdHoursBefore: number, sent: { long?: boolean; short?: boolean } = {}) => ({
    start_at: START,
    created_at: hoursBefore(createdHoursBefore).toISOString(),
    reminder_24h_sent_at: sent.long ? 'x' : null,
    reminder_2h_sent_at: sent.short ? 'x' : null,
  })
  it('derives the long and short windows from settings', () => {
    expect(reminderWindows([24, 2])).toEqual({ long: 24, short: 2 })
    expect(reminderWindows([2, 48, 24])).toEqual({ long: 48, short: 2 })
    expect(reminderWindows([24])).toEqual({ long: 24, short: null })
    expect(reminderWindows([3])).toEqual({ long: null, short: 3 })
    expect(reminderWindows([])).toEqual({ long: null, short: null })
  })
  it('sends the 24h reminder inside its window, once', () => {
    expect(reminderKindFor(appt(72), hoursBefore(25), [24, 2])).toBeNull()
    expect(reminderKindFor(appt(72), hoursBefore(23), [24, 2])).toBe('long')
    expect(reminderKindFor(appt(72, { long: true }), hoursBefore(23), [24, 2])).toBeNull()
  })
  it('sends the 2h reminder inside its window, once, even if the 24h one was sent', () => {
    expect(reminderKindFor(appt(72, { long: true }), hoursBefore(1.5), [24, 2])).toBe('short')
    expect(reminderKindFor(appt(72, { long: true, short: true }), hoursBefore(1.5), [24, 2])).toBeNull()
  })
  it('skips reminders for bookings made after the window opened', () => {
    expect(reminderKindFor(appt(10), hoursBefore(9), [24, 2])).toBeNull() // booked 10h ahead: no "24h" reminder
    expect(reminderKindFor(appt(10), hoursBefore(1), [24, 2])).toBe('short')
    expect(reminderKindFor(appt(1), hoursBefore(0.5), [24, 2])).toBeNull()
  })
  it('never reminds after the start', () => {
    expect(reminderKindFor(appt(72), new Date(Date.parse(START) + 60_000), [24, 2])).toBeNull()
  })
})
