/**
 * Every per-IP rate limit (staff sign-in, SMS codes, public forms) keys on clientIpFrom. In
 * production the app listens on 127.0.0.1 behind nginx, which sets X-Real-IP and appends the
 * connecting address to X-Forwarded-For, so anything a client puts in those headers must not win.
 */
import { describe, expect, it } from 'vitest'
import { clientIpFrom } from '@/lib/security/guard'

const ip = (h: Record<string, string>) => clientIpFrom(new Headers(h))

describe('clientIpFrom', () => {
  it('uses the address nginx saw (X-Real-IP)', () => {
    expect(ip({ 'x-real-ip': '198.51.100.7' })).toBe('198.51.100.7')
  })

  it('ignores a forged X-Forwarded-For when X-Real-IP is present', () => {
    expect(ip({ 'x-real-ip': '198.51.100.7', 'x-forwarded-for': '1.2.3.4, 198.51.100.7' })).toBe('198.51.100.7')
  })

  it('otherwise takes the last forwarded hop (the one our proxy appended), not the first', () => {
    expect(ip({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 198.51.100.7' })).toBe('198.51.100.7')
    expect(ip({ 'x-forwarded-for': ' 198.51.100.7 ' })).toBe('198.51.100.7')
    expect(ip({ 'x-forwarded-for': '1.2.3.4, , 198.51.100.7,' })).toBe('198.51.100.7')
  })

  it('cannot be rotated by changing the spoofable part of the header', () => {
    const a = ip({ 'x-real-ip': '198.51.100.7', 'x-forwarded-for': 'random-1, 198.51.100.7' })
    const b = ip({ 'x-real-ip': '198.51.100.7', 'x-forwarded-for': 'random-2, 198.51.100.7' })
    expect(a).toBe(b)
  })

  it('falls back to "unknown" without proxy headers', () => {
    expect(ip({})).toBe('unknown')
    expect(ip({ 'x-forwarded-for': ' , ' })).toBe('unknown')
    expect(ip({ 'x-real-ip': '  ' })).toBe('unknown')
  })
})
