import 'server-only'
import { env, integrations } from '@/lib/env'

/**
 * Razorpay operating mode.
 *  - live:     keys configured (rzp_test_… or rzp_live_…); real API calls.
 *  - mock:     no keys and not production. Deterministic mock ids, no network, and a development
 *              payment simulator that drives the same processing path as the webhook.
 *  - disabled: production without keys. Online payment is unavailable (pay at clinic only).
 */
export type RazorpayMode = 'live' | 'mock' | 'disabled'

export function razorpayMode(): RazorpayMode {
  if (integrations.razorpay) return 'live'
  return process.env.NODE_ENV !== 'production' ? 'mock' : 'disabled'
}

export function isMockMode(): boolean {
  return razorpayMode() === 'mock'
}

// Development-only secrets used by mock mode so signature checks run on the same code path.
// They are never used when real keys are configured or in production.
const MOCK_KEY_SECRET = 'kd_mock_key_secret_development_only'
const MOCK_WEBHOOK_SECRET = 'kd_mock_webhook_secret_development_only'

/** Secret for checkout and payment-link signatures, or null when payments are disabled. */
export function keySecret(): string | null {
  const mode = razorpayMode()
  if (mode === 'live') return env.razorpay.keySecret ?? null
  return mode === 'mock' ? MOCK_KEY_SECRET : null
}

/** Webhook signing secret, or null when not configured (the webhook then rejects everything). */
export function webhookSecret(): string | null {
  const mode = razorpayMode()
  if (mode === 'live') return env.razorpay.webhookSecret ?? null
  return mode === 'mock' ? (env.razorpay.webhookSecret ?? MOCK_WEBHOOK_SECRET) : null
}

/** Public key id for checkout.js; null outside live mode. */
export function publicKeyId(): string | null {
  return razorpayMode() === 'live' ? (env.razorpay.keyId ?? null) : null
}

export function isMockId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('mock_')
}
