/**
 * Staff password checks (website and admin app share them): limited per address and email, and per
 * account from any address, so guessing a password spread across many machines stays slow.
 */
import { describe, expect, it } from 'vitest'
import { verifyStaffPassword } from '@/lib/auth/sign-in'
import { rateLimit } from '@/lib/security/guard'
import { addStaff, setupAppDb, TEST_PASSWORD } from '../support/app-db'

await setupAppDb()

describe('verifyStaffPassword', () => {
  it('signs in with the right password and refuses a wrong one', async () => {
    await addStaff('reception1@keshderma.test', 'reception')
    expect(await verifyStaffPassword('reception1@keshderma.test', TEST_PASSWORD, '198.51.100.1')).toMatchObject({ ok: true })
    expect(await verifyStaffPassword('reception1@keshderma.test', 'wrong-password', '198.51.100.1')).toMatchObject({ ok: false, code: 'invalid_credentials' })
    expect(await verifyStaffPassword('nobody@keshderma.test', TEST_PASSWORD, '198.51.100.1')).toMatchObject({ ok: false, code: 'invalid_credentials' })
  })

  it('stops one address after 8 tries at an account', async () => {
    await addStaff('reception2@keshderma.test', 'reception')
    for (let i = 0; i < 8; i++) await rateLimit('admin-login', '198.51.100.2:reception2@keshderma.test', 8, 900)
    expect(await verifyStaffPassword('reception2@keshderma.test', TEST_PASSWORD, '198.51.100.2')).toMatchObject({ ok: false, code: 'rate_limited' })
    // Another address is still let in...
    expect(await verifyStaffPassword('reception2@keshderma.test', TEST_PASSWORD, '198.51.100.3')).toMatchObject({ ok: true })
  })

  it('stops an account being guessed from many addresses', async () => {
    await addStaff('doctor1@keshderma.test', 'doctor')
    // 30 failed attempts, each from a different address (as a botnet, or forged headers, would).
    for (let i = 0; i < 30; i++) await rateLimit('admin-login-account', 'doctor1@keshderma.test', 30, 3600)
    expect(await verifyStaffPassword('doctor1@keshderma.test', TEST_PASSWORD, '203.0.113.250')).toMatchObject({ ok: false, code: 'rate_limited' })
    // ...regardless of letter case in the email.
    expect(await verifyStaffPassword('Doctor1@KeshDerma.test', TEST_PASSWORD, '203.0.113.251')).toMatchObject({ ok: false, code: 'rate_limited' })
  })
})
