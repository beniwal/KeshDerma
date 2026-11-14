'use server'
import { z } from 'zod'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { isMockMode } from '@/lib/razorpay/config'
import { confirmCheckout } from './checkout'
import { simulateOrderPayment } from './mock'

/**
 * Public server actions used by CheckoutPanel. They take only ids and signatures from the
 * browser; amounts and state always come from the database.
 */
export type CheckoutActionResult =
  | { ok: true; next: 'success' | 'pay_page' }
  | { ok: false; error: 'invalid' | 'failed' | 'rate_limited' | 'unavailable' | 'server'; reason?: string }

const verifySchema = z.object({
  orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/i),
})

export async function verifyCheckout(input: { orderId: string; paymentId: string; signature: string }): Promise<CheckoutActionResult> {
  const parsed = verifySchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'invalid' }
  if (!(await rateLimit('checkout-verify', await clientIp(), 20, 600))) return { ok: false, error: 'rate_limited' }
  try {
    const res = await confirmCheckout(parsed.data.orderId, parsed.data.paymentId, parsed.data.signature, { defer: true })
    if (!res.ok) return { ok: false, error: res.error === 'failed' ? 'failed' : 'invalid' }
    return { ok: true, next: res.outcome === 'conflict' || res.outcome === 'duplicate' ? 'pay_page' : 'success' }
  } catch (err) {
    console.error('[payments] verifyCheckout failed', err instanceof Error ? err.message : err)
    return { ok: false, error: 'server' }
  }
}

const simulateSchema = z.object({
  orderId: z.string().regex(/^mock_order_[A-Za-z0-9]{6,40}$/),
  outcome: z.enum(['success', 'failure']),
})

/** Development payment simulator. Refused unless mock mode (no keys, not production). */
export async function simulateCheckout(input: { orderId: string; outcome: 'success' | 'failure' }): Promise<CheckoutActionResult> {
  if (!isMockMode()) return { ok: false, error: 'unavailable' }
  const parsed = simulateSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'invalid' }
  if (!(await rateLimit('checkout-simulate', await clientIp(), 60, 600))) return { ok: false, error: 'rate_limited' }
  try {
    const res = await simulateOrderPayment(parsed.data.orderId, parsed.data.outcome)
    if (parsed.data.outcome === 'failure') return { ok: false, error: 'failed', reason: res.failureReason ?? undefined }
    return { ok: true, next: res.status === 'captured' ? 'success' : 'pay_page' }
  } catch (err) {
    console.error('[payments] simulateCheckout failed', err instanceof Error ? err.message : err)
    return { ok: false, error: 'server' }
  }
}
