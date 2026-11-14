import { createHash } from 'node:crypto'
import { webhookSecret } from '@/lib/razorpay/config'
import { verifyWebhookSignature } from '@/lib/razorpay/signature'
import type { RazorpayWebhookEvent } from '@/lib/razorpay/types'
import { ingestEvent } from '@/lib/payments/events'

/**
 * Razorpay webhook (source of truth for payment state).
 * Subscribe to: payment.captured, payment.failed, order.paid, refund.processed, refund.failed,
 * payment_link.paid, payment_link.cancelled, payment_link.expired.
 *
 * - The raw body is verified with HMAC-SHA256 against X-Razorpay-Signature (constant time).
 * - Events are stored by X-Razorpay-Event-Id; a processed duplicate returns 200 without work.
 * - A processing error is stored on the event and answered with 500 so Razorpay retries;
 *   every handler is idempotent, so retries are safe.
 */
export async function POST(request: Request) {
  const secret = webhookSecret()
  if (!secret) return Response.json({ ok: false, error: 'not_configured' }, { status: 503 })

  const raw = Buffer.from(await request.arrayBuffer())
  if (!verifyWebhookSignature(raw, request.headers.get('x-razorpay-signature'), secret)) {
    return Response.json({ ok: false, error: 'invalid_signature' }, { status: 401 })
  }

  let event: RazorpayWebhookEvent
  try {
    event = JSON.parse(raw.toString('utf8')) as RazorpayWebhookEvent
  } catch {
    return Response.json({ ok: false, error: 'invalid_json' }, { status: 400 })
  }
  if (!event || typeof event.event !== 'string' || typeof event.payload !== 'object' || event.payload === null) {
    return Response.json({ ok: false, error: 'invalid_event' }, { status: 400 })
  }

  const header = request.headers.get('x-razorpay-event-id')
  const eventId =
    header && /^[A-Za-z0-9_.:-]{1,80}$/.test(header) ? header : `sha256_${createHash('sha256').update(raw).digest('hex').slice(0, 40)}`

  try {
    const status = await ingestEvent(eventId, event)
    return Response.json({ ok: true, status })
  } catch (err) {
    console.error('[razorpay:webhook] processing failed', eventId, event.event, err instanceof Error ? err.message : err)
    return Response.json({ ok: false, error: 'processing_failed' }, { status: 500 })
  }
}
