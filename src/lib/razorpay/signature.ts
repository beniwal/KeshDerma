import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Razorpay signature checks. All comparisons are constant time and every function returns false
 * (never throws) for missing or malformed input.
 */

function hmacSha256Hex(secret: string, payload: string | Uint8Array): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}

function constantTimeHexEqual(expectedHex: string, given: string | null | undefined): boolean {
  if (typeof given !== 'string') return false
  const g = given.trim().toLowerCase()
  if (!/^[0-9a-f]+$/.test(g)) return false
  const a = Buffer.from(expectedHex, 'utf8')
  const b = Buffer.from(g, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Checkout success: HMAC-SHA256("<order_id>|<payment_id>", key_secret). */
export function checkoutSignature(orderId: string, paymentId: string, secret: string): string {
  return hmacSha256Hex(secret, `${orderId}|${paymentId}`)
}

export function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!secret || !orderId || !paymentId) return false
  return constantTimeHexEqual(checkoutSignature(orderId, paymentId, secret), signature)
}

/** Webhook: HMAC-SHA256(raw request body, webhook secret) in the X-Razorpay-Signature header. */
export function webhookSignature(rawBody: string | Uint8Array, secret: string): string {
  return hmacSha256Hex(secret, rawBody)
}

export function verifyWebhookSignature(
  rawBody: string | Uint8Array,
  header: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!secret || rawBody == null) return false
  return constantTimeHexEqual(webhookSignature(rawBody, secret), header)
}

export type PaymentLinkCallbackParams = {
  paymentLinkId: string
  referenceId: string
  status: string
  paymentId: string
  signature: string
}

/**
 * Payment link callback:
 * HMAC-SHA256("<payment_link_id>|<reference_id>|<status>|<payment_id>", key_secret).
 */
export function paymentLinkSignature(p: Omit<PaymentLinkCallbackParams, 'signature'>, secret: string): string {
  return hmacSha256Hex(secret, `${p.paymentLinkId}|${p.referenceId}|${p.status}|${p.paymentId}`)
}

export function verifyPaymentLinkSignature(p: Partial<PaymentLinkCallbackParams>, secret: string | null | undefined): boolean {
  if (!secret || !p.paymentLinkId || !p.paymentId || !p.status || p.referenceId == null) return false
  return constantTimeHexEqual(
    paymentLinkSignature(
      { paymentLinkId: p.paymentLinkId, referenceId: p.referenceId, status: p.status, paymentId: p.paymentId },
      secret,
    ),
    p.signature,
  )
}
