import 'server-only'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '@/lib/env'

/** URL-safe random token (default 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

/** SHA-256 hex digest. Store only hashes of bearer tokens (e.g. appointment manage links). */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

/** HMAC-SHA256 hex digest with an explicit secret. */
export function hmacHex(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}

/** Constant-time comparison of two hex or ASCII strings. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

/**
 * Short-lived signed value: "<payload>.<expiry>.<sig>". Used for links that must not be guessable
 * but do not need a database row (e.g. invoice download links).
 */
export function signValue(payload: string, ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  const body = `${payload}.${exp}`
  return `${body}.${hmacHex(env.tokenSecret, body).slice(0, 32)}`
}

export function verifySignedValue(token: string): string | null {
  const parts = token.split('.')
  if (parts.length < 3) return null
  const sig = parts.pop()!
  const exp = Number(parts.pop())
  const payload = parts.join('.')
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null
  const expected = hmacHex(env.tokenSecret, `${payload}.${exp}`).slice(0, 32)
  return safeEqual(sig, expected) ? payload : null
}
