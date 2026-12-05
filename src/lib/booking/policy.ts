/**
 * Booking policy: pure rules for cancellation, rescheduling and refunds.
 * Inputs are plain values so the same rules drive the patient page, admin and tests.
 */
import type { BookingSettings } from '@/lib/settings-schema'

const HOUR = 3_600_000

type ApptLike = { status: string; start_at: string; hold_expires_at?: string | null }

const ms = (v: string | Date) => (typeof v === 'string' ? Date.parse(v) : v.getTime())

/** Hours from `now` until the appointment starts (negative once it has started). */
export function hoursUntil(startAt: string | Date, now: Date): number {
  return (ms(startAt) - now.getTime()) / HOUR
}

/** A held booking whose payment window has run out. */
export function isHoldExpired(appt: ApptLike, now: Date): boolean {
  return appt.status === 'held' && !!appt.hold_expires_at && ms(appt.hold_expires_at) <= now.getTime()
}

/** Live = still occupying its slot (confirmed, or held with time left to pay). */
export function isLive(appt: ApptLike, now: Date): boolean {
  return appt.status === 'confirmed' || (appt.status === 'held' && !isHoldExpired(appt, now))
}

/** Refund percentage the policy gives for a patient cancellation made at `now`. */
export function refundPercentFor(startAt: string | Date, now: Date, s: BookingSettings): number {
  return hoursUntil(startAt, now) >= s.fullRefundBeforeHours ? 100 : s.lateCancelRefundPercent
}

/** Patients may cancel online until `cancelCutoffHours` before the start. */
export function canPatientCancel(appt: ApptLike, now: Date, s: BookingSettings): boolean {
  return isLive(appt, now) && hoursUntil(appt.start_at, now) >= s.cancelCutoffHours
}

/** Patients may reschedule online until `rescheduleCutoffHours` before the start. */
export function canPatientReschedule(appt: ApptLike, now: Date, s: BookingSettings): boolean {
  return isLive(appt, now) && hoursUntil(appt.start_at, now) >= s.rescheduleCutoffHours
}

/** Paise refunded for a payment of `paidPaise` at `percent`. Rounded down to whole rupees' paise. */
export function refundAmount(paidPaise: number, percent: number): number {
  const p = Math.max(0, Math.min(100, percent))
  return Math.floor((paidPaise * p) / 100)
}

export type PaymentChoice = 'online' | 'at_clinic'

/**
 * Payment modes a patient can choose for a service and consultation mode. Free services need none.
 * "at_clinic" means pay later: for a video consultation the clinic sends a payment link before
 * the consultation. The practice is online, so video consultations offer it too; it is also the
 * way through when online payment is unavailable.
 */
export function allowedPaymentModes(
  service: { payment_options: string; fee_paise: number },
  // Kept so callers state the consultation mode; both modes currently allow the same choices.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _mode: 'in_clinic' | 'video',
): PaymentChoice[] {
  if (service.fee_paise <= 0) return ['at_clinic']
  if (service.payment_options === 'online') return ['online']
  if (service.payment_options === 'at_clinic') return ['at_clinic']
  return ['online', 'at_clinic']
}
