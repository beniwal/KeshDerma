/**
 * Admin app sign-in over /api/v1: passwords, two-factor, token refresh and rotation, revocation,
 * and the rules shared with the admin panel (active login, password changes, two-factor).
 */
import { and, eq } from 'drizzle-orm'
import { SignJWT } from 'jose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { app_sessions, audit_log, staff, users } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { env } from '@/lib/env'
import { readSession, sessionKey } from '@/lib/auth/session'
import { revokeStaffAppSessions } from '@/lib/auth/app-sessions'
import { sha256 } from '@/lib/security/tokens'
import { newTotpSecret, totpCode } from '@/lib/auth/totp'
import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { POST as login } from '@/app/api/v1/staff/auth/login/route'
import { POST as mfaEnroll } from '@/app/api/v1/staff/auth/mfa/enroll/route'
import { POST as mfaVerify } from '@/app/api/v1/staff/auth/mfa/verify/route'
import { POST as refresh } from '@/app/api/v1/auth/refresh/route'
import { POST as logout } from '@/app/api/v1/auth/logout/route'
import { GET as me } from '@/app/api/v1/staff/me/route'
import { GET as listDevices } from '@/app/api/v1/staff/devices/route'
import { DELETE as revokeDevice } from '@/app/api/v1/staff/devices/[id]/route'
import { PUT as pushToken } from '@/app/api/v1/staff/push-token/route'
import { GET as meta } from '@/app/api/v1/meta/route'
import { addStaff, setupAppDb, TEST_PASSWORD } from '../support/app-db'
import { call, device } from '../support/api'

const db = await setupAppDb()
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111'

const ownerSecret = newTotpSecret()
const ownerId = await addStaff('owner@test.local', 'owner', { totpSecret: ownerSecret })
const receptionId = await addStaff('reception@test.local', 'reception')
await addStaff('doctor@test.local', 'doctor', { doctorId: DOCTOR_ID })

let ipSeq = 0
/** Signs in a staff member without two-factor; each call is a fresh install and IP (rate limits). */
async function signIn(email: string, dev = device()) {
  const res = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email, password: TEST_PASSWORD, device: dev }, ip: `198.51.100.${++ipSeq}` })
  expect(res.status, JSON.stringify(res.error)).toBe(200)
  expect(res.data.status).toBe('ok')
  return res.data.tokens as { access_token: string; refresh_token: string; refresh_expires_at: string }
}

/** The owner has two-factor: password, then a code. A code can't be used twice, so forget the last one first. */
async function signInOwner() {
  const first = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'owner@test.local', password: TEST_PASSWORD, device: device() }, ip: `198.51.100.${++ipSeq}` })
  expect(first.data.status).toBe('mfa_required')
  await db.update(users).set({ totp_last_step: null }).where(eq(users.id, ownerId))
  const res = await call(mfaVerify, 'POST', '/api/v1/staff/auth/mfa/verify', {
    body: { mfa_ticket: first.data.mfa_ticket, code: totpCode(ownerSecret), device: device() },
  })
  expect(res.status, JSON.stringify(res.error)).toBe(200)
  return res.data.tokens as { access_token: string; refresh_token: string }
}

const sessionOf = (userId: string) => db.select().from(app_sessions).where(eq(app_sessions.user_id, userId))

afterEach(() => {
  vi.useRealTimers()
})

describe('sign-in', () => {
  it('signs a staff member in, and /me returns their profile and what their role may open', async () => {
    const tokens = await signIn('reception@test.local')
    const res = await call(me, 'GET', '/api/v1/staff/me', { token: tokens.access_token })
    expect(res.status).toBe(200)
    expect(res.data.user).toMatchObject({ id: receptionId, email: 'reception@test.local', role: 'reception', doctor_id: null })
    expect(res.data.permissions).toMatchObject({ appointments: true, paymentsEdit: true, refunds: false, settings: false })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-request-id')).toBeTruthy()
  })

  it('refuses a wrong password, an unknown email and a deactivated login', async () => {
    const wrong = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'reception@test.local', password: 'nope-nope-1', device: device() }, ip: '192.0.2.1' })
    expect(wrong.status).toBe(401)
    expect(wrong.error?.code).toBe('invalid_credentials')
    const unknown = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'nobody@test.local', password: TEST_PASSWORD, device: device() }, ip: '192.0.2.1' })
    expect(unknown.error?.code).toBe('invalid_credentials')

    const id = await addStaff('former@test.local', 'reception')
    await db.update(staff).set({ active: false }).where(eq(staff.user_id, id))
    const inactive = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'former@test.local', password: TEST_PASSWORD, device: device() }, ip: '192.0.2.1' })
    expect(inactive.status).toBe(403)
    expect(inactive.error?.code).toBe('no_access')
  })

  it('rate limits sign-in per IP and email, shared with the admin panel', async () => {
    let last
    for (let i = 0; i < 9; i++) {
      last = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'doctor@test.local', password: 'wrong-pass-1', device: device() }, ip: '192.0.2.99' })
    }
    expect(last!.status).toBe(429)
    expect(last!.headers.get('retry-after')).toBe('900')
  })

  it('reports invalid input field by field, and invalid JSON', async () => {
    const res = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'reception@test.local', password: TEST_PASSWORD } })
    expect(res.status).toBe(400)
    expect(res.error?.code).toBe('validation_failed')
    expect(Object.keys(res.error?.fields ?? {})).toContain('device')
    const bad = await call(login, 'POST', '/api/v1/staff/auth/login', { raw: '{"email":' })
    expect(bad.status).toBe(400)
    expect(bad.error?.code).toBe('invalid_json')
  })

  it('makes an owner without two-factor enrol, then signs them in at aal2', async () => {
    const newOwnerId = await addStaff('second-owner@test.local', 'owner')
    expect(env.requireOwnerMfa).toBe(true)
    const first = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'second-owner@test.local', password: TEST_PASSWORD, device: device() }, ip: '192.0.2.7' })
    expect(first.data.status).toBe('mfa_enroll_required')
    expect(await sessionOf(newOwnerId)).toHaveLength(0) // no session before two-factor

    const enrol = await call(mfaEnroll, 'POST', '/api/v1/staff/auth/mfa/enroll', { body: { mfa_ticket: first.data.mfa_ticket } })
    expect(enrol.status).toBe(200)
    expect(enrol.data.otpauth_uri).toContain(`secret=${enrol.data.secret}`)

    const wrongCode = await call(mfaVerify, 'POST', '/api/v1/staff/auth/mfa/verify', { body: { mfa_ticket: first.data.mfa_ticket, code: '000000', device: device() } })
    expect(wrongCode.status).toBe(400)
    expect(wrongCode.error?.code).toBe('invalid_code')

    const verified = await call(mfaVerify, 'POST', '/api/v1/staff/auth/mfa/verify', {
      body: { mfa_ticket: first.data.mfa_ticket, code: totpCode(enrol.data.secret), device: device() },
    })
    expect(verified.status).toBe(200)
    expect((await sessionOf(newOwnerId))[0].aal).toBe('aal2')
    expect((await db.select().from(users).where(eq(users.id, newOwnerId)))[0]?.totp_confirmed_at).toBeTruthy()
    const profile = await call(me, 'GET', '/api/v1/staff/me', { token: verified.data.tokens.access_token })
    expect(profile.data.permissions.settings).toBe(true)

    // Enrolled now: a second enrolment is refused.
    const again = await call(mfaEnroll, 'POST', '/api/v1/staff/auth/mfa/enroll', { body: { mfa_ticket: first.data.mfa_ticket } })
    expect(again.status).toBe(409)
  })

  it('refuses a forged or expired two-factor ticket', async () => {
    const forged = await call(mfaVerify, 'POST', '/api/v1/staff/auth/mfa/verify', { body: { mfa_ticket: 'abc.def.ghi', code: '123456', device: device() } })
    expect(forged.status).toBe(401)
    expect(forged.error?.code).toBe('mfa_ticket_invalid')

    const first = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'owner@test.local', password: TEST_PASSWORD, device: device() }, ip: '192.0.2.8' })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 6 * 60_000)
    const late = await call(mfaVerify, 'POST', '/api/v1/staff/auth/mfa/verify', { body: { mfa_ticket: first.data.mfa_ticket, code: totpCode(ownerSecret), device: device() } })
    expect(late.error?.code).toBe('mfa_ticket_invalid')
  })
})

describe('tokens', () => {
  it('keeps app tokens and the admin panel cookie apart', async () => {
    const tokens = await signIn('reception@test.local')
    // The app's access token is not a valid session cookie...
    expect(await readSession(tokens.access_token)).toBeNull()
    // ...and a session cookie is not a valid app token.
    const cookie = await new SignJWT({ uid: receptionId, aal: 'aal1' }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(sessionKey())
    const res = await call(me, 'GET', '/api/v1/staff/me', { token: cookie })
    expect(res.status).toBe(401)
    expect(res.error?.code).toBe('unauthenticated')
    expect((await call(me, 'GET', '/api/v1/staff/me')).error?.code).toBe('unauthenticated')
  })

  it('expires access tokens after 15 minutes', async () => {
    const tokens = await signIn('reception@test.local')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 16 * 60_000)
    const res = await call(me, 'GET', '/api/v1/staff/me', { token: tokens.access_token })
    expect(res.status).toBe(401)
    expect(res.error?.code).toBe('token_expired')
  })

  it('rotates the refresh token, allows a quick retry, and revokes the session when an old token comes back later', async () => {
    const t1 = await signIn('reception@test.local')
    const r2 = await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: t1.refresh_token } })
    expect(r2.status).toBe(200)
    expect(r2.data.tokens.refresh_token).not.toBe(t1.refresh_token)

    // The response was lost and the app retried with the same token: still accepted, within a minute.
    const retry = await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: t1.refresh_token } })
    expect(retry.status).toBe(200)
    const current = retry.data.tokens

    // Later, the old token again: someone copied it. The whole session ends.
    const [session] = await db.select().from(app_sessions).where(eq(app_sessions.refresh_hash, sha256(current.refresh_token)))
    await db.update(app_sessions).set({ refreshed_at: iso(Date.now() - 120_000) }).where(eq(app_sessions.id, session.id))
    const reused = await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: t1.refresh_token } })
    expect(reused.status).toBe(401)
    expect(reused.error?.code).toBe('refresh_reused')
    expect((await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: current.refresh_token } })).error?.code).toBe('session_revoked')
    expect((await call(me, 'GET', '/api/v1/staff/me', { token: current.access_token })).error?.code).toBe('session_revoked')
  })

  it('refuses an unknown refresh token, and ends a staff session after 7 idle days', async () => {
    expect((await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: 'not-a-token' } })).error?.code).toBe('invalid_refresh')
    const tokens = await signIn('reception@test.local')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 8 * 86_400_000)
    const res = await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: tokens.refresh_token } })
    expect(res.error?.code).toBe('session_expired')
  })

  it('signs out with the refresh token, even after the access token expired', async () => {
    const tokens = await signIn('reception@test.local')
    const res = await call(logout, 'POST', '/api/v1/auth/logout', { body: { refresh_token: tokens.refresh_token } })
    expect(res.status).toBe(200)
    expect((await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: tokens.refresh_token } })).error?.code).toBe('session_revoked')
    // Unknown tokens are ignored, so signing out twice is fine.
    expect((await call(logout, 'POST', '/api/v1/auth/logout', { body: { refresh_token: tokens.refresh_token } })).status).toBe(200)
  })

  it('replaces the previous session when the same install signs in again', async () => {
    const dev = device()
    const first = await signIn('reception@test.local', dev)
    await signIn('reception@test.local', dev)
    expect((await call(me, 'GET', '/api/v1/staff/me', { token: first.access_token })).error?.code).toBe('session_revoked')
  })
})

describe('rules shared with the admin panel', () => {
  it('signs out a deactivated staff member at once, and their refresh is refused', async () => {
    const id = await addStaff('leaver@test.local', 'reception')
    const tokens = await signIn('leaver@test.local')
    await db.update(staff).set({ active: false }).where(eq(staff.user_id, id))
    expect((await call(me, 'GET', '/api/v1/staff/me', { token: tokens.access_token })).error?.code).toBe('session_revoked')
    expect((await call(refresh, 'POST', '/api/v1/auth/refresh', { body: { refresh_token: tokens.refresh_token } })).error?.code).toBe('session_revoked')
    expect((await sessionOf(id))[0].revoked_reason).toBe('staff_inactive')
  })

  it('ends sessions that started before a password change', async () => {
    const id = await addStaff('changer@test.local', 'reception')
    const tokens = await signIn('changer@test.local')
    await db.update(users).set({ password_changed_at: iso(Date.now() + 2000) }).where(eq(users.id, id))
    expect((await call(me, 'GET', '/api/v1/staff/me', { token: tokens.access_token })).error?.code).toBe('session_revoked')
  })

  it('revokes every session of a staff member (deactivation, password change)', async () => {
    const id = await addStaff('two-phones@test.local', 'reception')
    await signIn('two-phones@test.local')
    await signIn('two-phones@test.local')
    expect(await revokeStaffAppSessions(id, 'deactivated')).toBe(2)
    expect((await sessionOf(id)).every((s) => s.revoked_reason === 'deactivated')).toBe(true)
  })

  it('asks for a new sign-in once two-factor is set up after this phone signed in', async () => {
    const id = await addStaff('late-mfa@test.local', 'reception')
    const tokens = await signIn('late-mfa@test.local')
    await db.update(users).set({ totp_secret: newTotpSecret(), totp_confirmed_at: iso() }).where(eq(users.id, id))
    const res = await call(me, 'GET', '/api/v1/staff/me', { token: tokens.access_token })
    expect(res.status).toBe(403)
    expect(res.error?.code).toBe('mfa_required')
  })

  it('checks the permission given to withApi', async () => {
    const settingsOnly = withApi({ auth: 'staff', permission: 'settings' }, async () => ok({ allowed: true }))
    const reception = await signIn('reception@test.local')
    const denied = await call(settingsOnly, 'GET', '/api/v1/test', { token: reception.access_token })
    expect(denied.status).toBe(403)
    expect(denied.error?.code).toBe('forbidden')
    const owner = await signInOwner()
    expect((await call(settingsOnly, 'GET', '/api/v1/test', { token: owner.access_token })).data).toEqual({ allowed: true })
  })
})

describe('devices', () => {
  it('lists your phones, signs one out, and lets only the owner sign out someone else', async () => {
    const id = await addStaff('devices@test.local', 'reception')
    const phoneA = await signIn('devices@test.local')
    await signIn('devices@test.local')
    const list = await call(listDevices, 'GET', '/api/v1/staff/devices', { token: phoneA.access_token })
    expect(list.data.devices).toHaveLength(2)
    const other = list.data.devices.find((d: { current: boolean }) => !d.current)

    const doctor = await signIn('doctor@test.local')
    const notYours = await call(revokeDevice, 'DELETE', `/api/v1/staff/devices/${other.id}`, { token: doctor.access_token, params: { id: other.id } })
    expect(notYours.status).toBe(404)

    const own = await call(revokeDevice, 'DELETE', `/api/v1/staff/devices/${other.id}`, { token: phoneA.access_token, params: { id: other.id } })
    expect(own.status).toBe(200)
    expect((await call(listDevices, 'GET', '/api/v1/staff/devices', { token: phoneA.access_token })).data.devices).toHaveLength(1)

    const owner = await signInOwner()
    const current = (await sessionOf(id)).find((s) => !s.revoked_at)!
    const byOwner = await call(revokeDevice, 'DELETE', `/api/v1/staff/devices/${current.id}`, { token: owner.access_token, params: { id: current.id } })
    expect(byOwner.status).toBe(200)
    expect((await call(me, 'GET', '/api/v1/staff/me', { token: phoneA.access_token })).error?.code).toBe('session_revoked')
    const entry = (await db.select().from(audit_log).where(and(eq(audit_log.action, 'staff.app_session_revoke'), eq(audit_log.actor_id, ownerId))))[0]
    expect(entry?.entity_id).toBe(id)
  })

  it('moves a push token to the phone that registers it last', async () => {
    const a = await signIn('reception@test.local')
    const b = await signIn('doctor@test.local')
    const token = 'ExponentPushToken[test-123]'
    expect((await call(pushToken, 'PUT', '/api/v1/staff/push-token', { token: a.access_token, body: { push_token: token } })).data).toEqual({ push_token: token, push_enabled: true, prefs: {} })
    await call(pushToken, 'PUT', '/api/v1/staff/push-token', { token: b.access_token, body: { push_token: token, enabled: false } })
    const holders = await db.select().from(app_sessions).where(eq(app_sessions.push_token, token))
    expect(holders).toHaveLength(1)
    expect(holders[0].push_enabled).toBe(false)
  })
})

describe('meta and versions', () => {
  it('returns the public app settings', async () => {
    const res = await call(meta, 'GET', '/api/v1/meta')
    expect(res.status).toBe(200)
    expect(res.data.api_version).toBe(1)
    expect(res.data.clinic.name).toBeTruthy()
    expect(res.data.payments).toHaveProperty('razorpay_key_id')
  })

  it('tells app versions below the minimum to update', async () => {
    env.appMinVersion.admin = '1.2.0'
    try {
      const old = await call(meta, 'GET', '/api/v1/meta', { headers: { 'X-App-Name': 'admin', 'X-App-Version': '1.1.9' } })
      expect(old.status).toBe(426)
      expect(old.error?.code).toBe('upgrade_required')
      expect((await call(meta, 'GET', '/api/v1/meta', { headers: { 'X-App-Name': 'admin', 'X-App-Version': '1.10.0' } })).status).toBe(200)
      // Another app's minimum doesn't apply.
      expect((await call(meta, 'GET', '/api/v1/meta', { headers: { 'X-App-Name': 'patient', 'X-App-Version': '1.0.0' } })).status).toBe(200)
      expect((await call(meta, 'GET', '/api/v1/meta')).data.min_app_versions.admin).toBe('1.2.0')
    } finally {
      env.appMinVersion.admin = undefined
    }
  })
})
