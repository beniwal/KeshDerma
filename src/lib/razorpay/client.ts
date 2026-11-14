import 'server-only'
import { createHash } from 'node:crypto'
import { env } from '@/lib/env'
import { razorpayMode } from './config'
import type { RazorpayNotes, RazorpayOrder, RazorpayPayment, RazorpayPaymentLink, RazorpayRefund } from './types'

/**
 * Minimal Razorpay REST client (fetch + Basic auth, no SDK).
 * In mock mode every call is answered locally with deterministic "mock_…" ids and no network.
 * Secrets are never logged; errors carry Razorpay's code and description only.
 */
const API = 'https://api.razorpay.com/v1'

export class RazorpayError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly field?: string | null,
    readonly reason?: string | null,
  ) {
    super(message)
    this.name = 'RazorpayError'
  }
}

/** Deterministic mock id: prefix + 14 characters derived from the seed (Razorpay ids are 14 too). */
export function mockId(prefix: 'mock_order_' | 'mock_pay_' | 'mock_plink_' | 'mock_rfnd_' | 'mock_evt_', seed: string): string {
  return `${prefix}${createHash('sha256').update(seed).digest('base64url').replace(/[-_]/g, 'x').slice(0, 14)}`
}

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = env.razorpay
  if (!keyId || !keySecret) throw new RazorpayError('Razorpay keys are not configured', 503, 'NOT_CONFIGURED')
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
  } catch (err) {
    throw new RazorpayError(`Razorpay request failed: ${err instanceof Error ? err.message : String(err)}`, 502, 'NETWORK')
  }
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    // fall through with null
  }
  if (!res.ok) {
    const e = (json as { error?: { code?: string; description?: string; field?: string; reason?: string } } | null)?.error
    throw new RazorpayError(e?.description ?? `Razorpay HTTP ${res.status}`, res.status, e?.code, e?.field ?? null, e?.reason ?? null)
  }
  return json as T
}

function now(): number {
  return Math.floor(Date.now() / 1000)
}

function isMock(): boolean {
  return razorpayMode() === 'mock'
}

function assertEnabled() {
  if (razorpayMode() === 'disabled') throw new RazorpayError('Online payments are not configured', 503, 'NOT_CONFIGURED')
}

// ----------------------------------------------------------------------------- orders

export type CreateOrderInput = { amount: number; currency: 'INR'; receipt: string; notes: RazorpayNotes }

/** `mockSeed` makes mock ids unique when the same request is legitimately repeated. */
export async function createOrder(input: CreateOrderInput, opts: { mockSeed?: string } = {}): Promise<RazorpayOrder> {
  assertEnabled()
  if (isMock()) {
    return {
      id: mockId('mock_order_', `${JSON.stringify(input)}|${opts.mockSeed ?? ''}`),
      entity: 'order',
      amount: input.amount,
      amount_paid: 0,
      amount_due: input.amount,
      currency: input.currency,
      receipt: input.receipt,
      status: 'created',
      attempts: 0,
      notes: input.notes,
      created_at: now(),
    }
  }
  return call<RazorpayOrder>('POST', '/orders', input)
}

export async function fetchPayment(paymentId: string): Promise<RazorpayPayment> {
  assertEnabled()
  if (isMock()) throw new RazorpayError('fetchPayment is not available in mock mode', 501, 'MOCK')
  return call<RazorpayPayment>('GET', `/payments/${encodeURIComponent(paymentId)}`)
}

export async function fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]> {
  assertEnabled()
  if (isMock()) return []
  const res = await call<{ items: RazorpayPayment[] }>('GET', `/orders/${encodeURIComponent(orderId)}/payments`)
  return res.items ?? []
}

// ----------------------------------------------------------------------------- refunds

export type CreateRefundInput = { amount: number; notes: RazorpayNotes; speed: 'normal' }

export async function createRefund(paymentId: string, input: CreateRefundInput): Promise<RazorpayRefund> {
  assertEnabled()
  if (isMock()) {
    return {
      id: mockId('mock_rfnd_', `${paymentId}|${JSON.stringify(input)}`),
      entity: 'refund',
      amount: input.amount,
      currency: 'INR',
      payment_id: paymentId,
      notes: input.notes,
      status: 'processed',
      speed_requested: input.speed,
      speed_processed: input.speed,
      created_at: now(),
    }
  }
  return call<RazorpayRefund>('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, input)
}

// ----------------------------------------------------------------------------- payment links

export type CreatePaymentLinkInput = {
  amount: number
  currency: 'INR'
  description: string
  reference_id?: string
  customer: { name: string; contact: string; email?: string }
  notify: { sms: boolean; email: boolean }
  reminder_enable: boolean
  callback_url: string
  callback_method: 'get'
  expire_by: number
  notes: RazorpayNotes
}

export async function createPaymentLink(input: CreatePaymentLinkInput): Promise<RazorpayPaymentLink> {
  assertEnabled()
  if (isMock()) {
    const id = mockId('mock_plink_', JSON.stringify(input))
    return {
      id,
      entity: 'payment_link',
      amount: input.amount,
      amount_paid: 0,
      currency: input.currency,
      description: input.description,
      reference_id: input.reference_id ?? null,
      // Same shape as a real short URL so the WhatsApp button suffix convention is exercised.
      short_url: `https://rzp.io/i/${id.slice('mock_plink_'.length, 'mock_plink_'.length + 8)}`,
      status: 'created',
      expire_by: input.expire_by,
      customer: input.customer,
      notes: input.notes,
      created_at: now(),
    }
  }
  return call<RazorpayPaymentLink>('POST', '/payment_links', { ...input, accept_partial: false })
}

export async function fetchPaymentLink(linkId: string): Promise<RazorpayPaymentLink> {
  assertEnabled()
  if (isMock()) throw new RazorpayError('fetchPaymentLink is not available in mock mode', 501, 'MOCK')
  return call<RazorpayPaymentLink>('GET', `/payment_links/${encodeURIComponent(linkId)}`)
}

export async function cancelPaymentLink(linkId: string): Promise<RazorpayPaymentLink> {
  assertEnabled()
  if (isMock()) {
    return {
      id: linkId,
      amount: 0,
      amount_paid: 0,
      currency: 'INR',
      description: null,
      reference_id: null,
      short_url: '',
      status: 'cancelled',
      expire_by: null,
      created_at: now(),
    }
  }
  return call<RazorpayPaymentLink>('POST', `/payment_links/${encodeURIComponent(linkId)}/cancel`)
}

/** The WhatsApp template button carries only the part of the short URL after "https://rzp.io/". */
export function paymentLinkButtonSuffix(shortUrl: string): string | undefined {
  const prefix = 'https://rzp.io/'
  return shortUrl.startsWith(prefix) ? shortUrl.slice(prefix.length) : undefined
}
