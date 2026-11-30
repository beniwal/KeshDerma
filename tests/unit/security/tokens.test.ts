/**
 * The signing helpers behind every patient link that works without signing in: appointment
 * manage links, invoice downloads and private-file links. A flaw here hands out medical records.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hmacHex, randomToken, safeEqual, sha256, signValue, verifySignedValue } from '@/lib/security/tokens'
import { env } from '@/lib/env'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('random tokens', () => {
  it('are URL-safe, 256 bits by default and never repeat', () => {
    const seen = new Set(Array.from({ length: 500 }, () => randomToken()))
    expect(seen.size).toBe(500)
    for (const t of seen) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/)
  })
})

describe('hashes', () => {
  it('match known SHA-256 and HMAC-SHA256 vectors', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hmacHex('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    )
  })
})

describe('safeEqual', () => {
  it('compares exactly, including length and case', () => {
    expect(safeEqual('abc123', 'abc123')).toBe(true)
    expect(safeEqual('abc123', 'abc124')).toBe(false)
    expect(safeEqual('abc123', 'ABC123')).toBe(false)
    expect(safeEqual('abc123', 'abc1234')).toBe(false)
    expect(safeEqual('', '')).toBe(true)
    expect(safeEqual('a', '')).toBe(false)
  })

  it('handles multi-byte text without throwing', () => {
    expect(safeEqual('नमस्ते', 'नमस्ते')).toBe(true)
    expect(safeEqual('नमस्ते', 'namaste')).toBe(false)
  })
})

describe('signed values', () => {
  it('round-trip, including payloads that contain dots', () => {
    expect(verifySignedValue(signValue('invoice-1', 60))).toBe('invoice-1')
    expect(verifySignedValue(signValue('results/2026/photo.v2.jpg', 60))).toBe('results/2026/photo.v2.jpg')
  })

  it('expire', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') })
    const token = signValue('invoice-1', 60)
    vi.setSystemTime(new Date('2026-01-01T00:00:59Z'))
    expect(verifySignedValue(token)).toBe('invoice-1')
    vi.setSystemTime(new Date('2026-01-01T00:01:01Z'))
    expect(verifySignedValue(token)).toBeNull()
  })

  it('reject a changed payload, a pushed-out expiry or a changed signature', () => {
    const token = signValue('invoice-1', 60)
    const [payload, exp, sig] = token.split('.')
    expect(verifySignedValue(`invoice-2.${exp}.${sig}`)).toBeNull()
    expect(verifySignedValue(`${payload}.${Number(exp) + 86_400}.${sig}`)).toBeNull()
    const flipped = sig.slice(0, -1) + (sig.at(-1) === '0' ? '1' : '0')
    expect(verifySignedValue(`${payload}.${exp}.${flipped}`)).toBeNull()
    expect(verifySignedValue(`${payload}.${exp}.${sig.slice(0, 16)}`)).toBeNull()
  })

  it('reject one signed with another secret (for example the public development default)', () => {
    const exp = Math.floor(Date.now() / 1000) + 60
    const forged = `invoice-1.${exp}.${createHmac('sha256', 'some-other-secret').update(`invoice-1.${exp}`).digest('hex').slice(0, 32)}`
    expect(verifySignedValue(forged)).toBeNull()
  })

  it('reject malformed input', () => {
    for (const bad of ['', 'x', 'a.b', '..', 'a..sig', 'a.NaN.sig', 'a.Infinity.sig', 'a.1e999.sig']) {
      expect(verifySignedValue(bad)).toBeNull()
    }
  })
})

describe('the link-signing secret', () => {
  it('comes from APP_TOKEN_SECRET when set', () => {
    vi.stubEnv('APP_TOKEN_SECRET', 'a-real-secret-of-at-least-thirty-two-chars')
    expect(env.tokenSecret).toBe('a-real-secret-of-at-least-thirty-two-chars')
  })

  it('has a development fallback, but refuses to sign anything in production without one', () => {
    vi.stubEnv('APP_TOKEN_SECRET', '')
    vi.stubEnv('NODE_ENV', 'development')
    expect(env.tokenSecret).toBeTruthy()
    vi.stubEnv('NODE_ENV', 'production')
    expect(() => env.tokenSecret).toThrow(/APP_TOKEN_SECRET/)
    expect(() => signValue('invoice-1', 60)).toThrow(/APP_TOKEN_SECRET/)
  })
})
