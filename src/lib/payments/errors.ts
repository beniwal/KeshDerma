import 'server-only'
import { PaymentError } from './data'

/** What staff see when a payment action fails (the admin panel and the admin app). */
export const PAYMENT_ERROR_TEXT: Record<PaymentError['code'], string> = {
  payments_disabled: 'Online payments are not configured (add the Razorpay keys).',
  not_found: 'Not found.',
  not_held: 'This booking is not waiting for payment.',
  not_online: 'This booking is not set to pay online.',
  no_fee: 'This booking has no fee.',
  hold_expired: 'The slot hold has ended.',
  not_refundable: 'Only captured payments can be refunded.',
  refund_exceeds_payment: 'That is more than is left to refund on this payment.',
  provider_error: 'Razorpay rejected the request.',
  no_provider_payment: 'This payment has no Razorpay payment id to refund.',
  already_paid: 'This booking already has a payment recorded.',
  invalid: 'This action is not allowed for this payment.',
}

/** A staff-facing message for an error thrown by a payment action. Unexpected errors are logged. */
export function paymentErrorText(err: unknown): string {
  if (err instanceof PaymentError) {
    const base = PAYMENT_ERROR_TEXT[err.code]
    return err.message && err.message !== err.code ? `${base} ${err.message}`.trim() : base
  }
  console.error('[admin/payments] action failed', err instanceof Error ? err.message : err)
  return 'Something went wrong. Please try again.'
}
