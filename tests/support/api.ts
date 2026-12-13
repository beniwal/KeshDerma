/**
 * Calling /api/v1 route handlers directly in tests, as the apps would over HTTP.
 */
import { randomUUID } from 'node:crypto'
import type { ApiRouteHandler } from '@/lib/api/v1/handler'

type CallOptions<P> = {
  body?: unknown
  /** A raw body, sent as it is (e.g. invalid JSON). */
  raw?: string
  token?: string
  headers?: Record<string, string>
  params?: P
  /** Client IP (x-forwarded-for). Rate limits are per IP, so tests that sign in a lot vary it. */
  ip?: string
}

/* eslint-disable @typescript-eslint/no-explicit-any -- response bodies are checked field by field */
export async function call<P>(handler: ApiRouteHandler<P>, method: string, path: string, opts: CallOptions<P> = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': opts.ip ?? '203.0.113.10', ...opts.headers }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body))
  const res = await handler(new Request(`http://localhost:3100${path}`, { method, headers, body }), { params: Promise.resolve((opts.params ?? {}) as P) })
  const json = (await res.json()) as { data?: any; meta?: any; error?: { code: string; message: string; fields?: Record<string, string>; request_id: string } }
  return { status: res.status, headers: res.headers, data: json.data, meta: json.meta, error: json.error }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** A device for sign-in. Each call is a new install unless an id is given. */
export function device(installId = `install-${randomUUID()}`) {
  return { install_id: installId, name: 'Test phone', platform: 'ios' as const }
}

let ipSeq = 0

/**
 * Signs a staff member in to the admin app (TEST_PASSWORD from app-db.ts) and returns the access
 * token. Pass the TOTP secret for accounts with two-factor. Each call uses a new IP and install.
 */
export async function signInStaff(email: string, opts: { password: string; totpSecret?: string; resetTotpStep?: () => Promise<unknown> }): Promise<string> {
  const { POST: login } = await import('@/app/api/v1/staff/auth/login/route')
  const ip = `198.18.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
  const first = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email, password: opts.password, device: device() }, ip })
  if (first.data?.status === 'ok') return first.data.tokens.access_token
  if (first.data?.status !== 'mfa_required' || !opts.totpSecret) throw new Error(`Sign-in for ${email} failed: ${JSON.stringify(first.error ?? first.data)}`)
  const { POST: verify } = await import('@/app/api/v1/staff/auth/mfa/verify/route')
  const { totpCode } = await import('@/lib/auth/totp')
  await opts.resetTotpStep?.()
  const res = await call(verify, 'POST', '/api/v1/staff/auth/mfa/verify', { body: { mfa_ticket: first.data.mfa_ticket, code: totpCode(opts.totpSecret), device: device() }, ip })
  if (res.status !== 200) throw new Error(`Two-factor for ${email} failed: ${JSON.stringify(res.error)}`)
  return res.data.tokens.access_token
}
