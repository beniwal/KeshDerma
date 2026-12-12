import 'server-only'
import { eq } from 'drizzle-orm'
import { db, appointments, payments } from '@/lib/db'
import { fetchPayment, fetchPaymentLink } from '@/lib/razorpay/client'
import { keySecret, razorpayMode } from '@/lib/razorpay/config'
import { verifyCheckoutSignature, verifyPaymentLinkSignature, type PaymentLinkCallbackParams } from '@/lib/razorpay/signature'
import type { RazorpayPayment } from '@/lib/razorpay/types'
import { applyAuthorizedPayment, applyCapturedPayment, type CaptureOutcome } from './capture'
import { applyPaymentLinkPaid } from './events'

export type CheckoutConfirmation =
  | { ok: true; outcome: CaptureOutcome; ref: string | null }
  | { ok: false; error: 'invalid' | 'not_found' | 'failed'; ref: string | null }

async function refFor(appointmentId: string | null): Promise<string | null> {
  if (!appointmentId) return null
  const [row] = await db.select({ ref: appointments.ref }).from(appointments).where(eq(appointments.id, appointmentId))
  return row?.ref ?? null
}

/**
 * Early, signature-verified confirmation after Razorpay Checkout or the hosted page returns.
 * Never trusts the browser alone: the signature must match, and the payment is re-read from the
 * Razorpay API (order and amount must match) before it is marked captured. The webhook remains
 * the source of truth and repeats any step that did not finish here.
 */
export async function confirmCheckout(
  orderId: string,
  paymentId: string,
  signature: string,
  opts: { defer: boolean },
): Promise<CheckoutConfirmation> {
  if (razorpayMode() !== 'live') return { ok: false, error: 'invalid', ref: null }
  if (!verifyCheckoutSignature(orderId, paymentId, signature, keySecret())) return { ok: false, error: 'invalid', ref: null }
  const [row] = await db.select().from(payments).where(eq(payments.razorpay_order_id, orderId))
  if (!row) return { ok: false, error: 'not_found', ref: null }
  const ref = await refFor(row.appointment_id)

  let p: RazorpayPayment | null = null
  try {
    p = await fetchPayment(paymentId)
  } catch (err) {
    console.error('[payments] fetchPayment failed during checkout confirmation', paymentId, err instanceof Error ? err.message : err)
  }
  if (p) {
    if (p.order_id !== orderId || p.amount !== row.amount_paise) return { ok: false, error: 'invalid', ref }
    if (p.status === 'captured') {
      const res = await applyCapturedPayment(row, p, { source: 'checkout', defer: opts.defer })
      return { ok: true, outcome: res.outcome, ref }
    }
    if (p.status === 'authorized') {
      const res = await applyAuthorizedPayment(row, p)
      return { ok: true, outcome: res.outcome, ref }
    }
    return { ok: false, error: 'failed', ref }
  }
  // Razorpay unreachable: the valid signature proves success. Secure the slot; the webhook captures.
  const res = await applyAuthorizedPayment(row, { id: paymentId, method: null })
  return { ok: true, outcome: res.outcome, ref }
}

/** Hosted payment-link callback (GET with razorpay_payment_link_* params). */
export async function confirmPaymentLinkCallback(params: Partial<PaymentLinkCallbackParams>): Promise<'paid' | 'failed' | 'invalid'> {
  if (razorpayMode() !== 'live') return 'invalid'
  if (!verifyPaymentLinkSignature(params, keySecret())) return 'invalid'
  if (params.status !== 'paid') return 'failed'
  try {
    const link = await fetchPaymentLink(params.paymentLinkId!)
    const payment = await fetchPayment(params.paymentId!)
    if (link.status === 'paid' && payment.status === 'captured') await applyPaymentLinkPaid(link, payment)
  } catch (err) {
    // The payment_link.paid webhook completes it.
    console.error('[payments] payment link callback reconcile failed', err instanceof Error ? err.message : err)
  }
  return 'paid'
}
