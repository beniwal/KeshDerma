import 'server-only'
import { headers } from 'next/headers'
import { hitRateLimit } from '@/lib/db/procedures'
import { getTurnstileConfig, turnstileConfigured } from '@/lib/integration-settings'
import { sha256 } from './tokens'

/** Best-effort client IP from proxy headers. */
export async function clientIp(): Promise<string> {
  return clientIpFrom(await headers())
}

/**
 * The same, from a request's headers (route handlers that are given the request).
 *
 * The app listens on 127.0.0.1 behind nginx, which sets `X-Real-IP` to the connecting address and
 * *appends* that address to any `X-Forwarded-For` the client sent. So the first forwarded entry is
 * whatever the client chose, and trusting it would let anyone dodge every per-IP rate limit by
 * sending a fresh value each time. Use `X-Real-IP`, or else the last forwarded hop (the one our
 * proxy added).
 */
export function clientIpFrom(h: Headers): string {
  const real = h.get('x-real-ip')?.trim()
  if (real) return real
  const hops = h.get('x-forwarded-for')?.split(',').map((s) => s.trim()).filter(Boolean)
  return hops?.at(-1) ?? 'unknown'
}

/**
 * Fixed-window rate limit stored in the database (no Redis needed).
 * Returns true when allowed. Keys are hashed so raw IPs are not stored.
 */
export async function rateLimit(bucket: string, identity: string, max: number, windowSeconds: number): Promise<boolean> {
  const key = `${bucket}:${sha256(identity).slice(0, 24)}`
  try {
    return await hitRateLimit(key, max, windowSeconds)
  } catch (err) {
    console.error('[rate-limit] failed open', err instanceof Error ? err.message : err)
    return true
  }
}

/**
 * Verify a Cloudflare Turnstile token. When Turnstile is not configured (development),
 * verification is skipped and returns true.
 */
export async function verifyTurnstile(token: string | null | undefined, ip?: string): Promise<boolean> {
  const turnstile = await getTurnstileConfig()
  if (!(await turnstileConfigured(turnstile))) return true
  if (!token) return false
  try {
    const body = new URLSearchParams({ secret: turnstile.secretKey, response: token })
    if (ip && ip !== 'unknown') body.set('remoteip', ip)
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(5000),
    })
    const json = (await res.json()) as { success?: boolean }
    return json.success === true
  } catch (err) {
    console.error('[turnstile] verification error', err)
    return false
  }
}

/**
 * Common guard for public form submissions: rate limit per IP plus Turnstile (unless `captcha: false`).
 * Limits are per IP and mobile networks share addresses between many customers, so keep them
 * generous: they stop floods, while Turnstile and honeypots stop bots.
 * Returns an error code the caller maps to a localized message, or null when allowed.
 */
export async function guardPublicForm(
  bucket: string,
  opts: { max?: number; windowSeconds?: number; turnstileToken?: string | null; captcha?: boolean } = {},
): Promise<'rate_limited' | 'captcha_failed' | null> {
  const ip = await clientIp()
  const allowed = await rateLimit(bucket, ip, opts.max ?? 20, opts.windowSeconds ?? 600)
  if (!allowed) return 'rate_limited'
  // A later step of a form whose first step passed the check (e.g. booking after the details).
  if (opts.captcha === false) return null
  const human = await verifyTurnstile(opts.turnstileToken, ip)
  if (!human) return 'captcha_failed'
  return null
}
