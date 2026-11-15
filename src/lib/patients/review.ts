import 'server-only'
import { env } from '@/lib/env'

/**
 * The App Review account. Apple and Google sign in to the live patient app with a fixed number and
 * code (APP_REVIEW_PHONE + APP_REVIEW_OTP). The number belongs to nobody at the clinic, so nothing is
 * sent to it by SMS, WhatsApp or email, staff get no alerts for its bookings, the doctor's calendar
 * is left alone, and its bookings are cancelled an hour after they are made (`cancelReviewBookings`)
 * so they never hold a real patient's slot for long.
 */
export function isAppReviewPhone(phone: string | null | undefined): boolean {
  return Boolean(phone && env.appReview.phone && env.appReview.otp && phone === env.appReview.phone)
}
