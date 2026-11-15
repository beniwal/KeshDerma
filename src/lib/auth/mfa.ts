import 'server-only'
import { eq } from 'drizzle-orm'
import { db, users } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { rateLimit } from '@/lib/security/guard'
import { audit } from '@/lib/audit'
import { newTotpSecret, totpUri, verifyTotp } from './totp'

/**
 * Two-factor enrolment and verification, shared by the admin panel (which then raises its cookie
 * session to aal2) and the admin app (which then starts an aal2 app session).
 */

/** Start (or restart) enrolment: a new pending secret and its otpauth:// link. */
export function beginMfaEnrollment(user: { id: string; email: string; hasVerifiedFactor: boolean }): { ok: true; secret: string; uri: string } | { ok: false; error: string } {
  if (user.hasVerifiedFactor) return { ok: false, error: 'Two-factor sign-in is already set up for this account.' }
  const secret = newTotpSecret()
  db.update(users).set({ totp_pending_secret: secret }).where(eq(users.id, user.id)).run()
  return { ok: true, secret, uri: totpUri(secret, user.email) }
}

export type MfaCheck = { ok: true; enrolled: boolean } | { ok: false; code: 'rate_limited' | 'session_ended' | 'not_started' | 'invalid_code'; error: string }

/**
 * Check a 6-digit code: against the confirmed secret (sign-in), or against the pending one
 * (enrolment, which then becomes the confirmed secret). A code can't be used twice.
 */
export async function checkMfaCode(user: { id: string; email: string }, code: string): Promise<MfaCheck> {
  if (!(await rateLimit('admin-mfa', user.id, 10, 900))) {
    return { ok: false, code: 'rate_limited', error: 'Too many attempts. Wait 15 minutes and try again.' }
  }
  const row = db.select().from(users).where(eq(users.id, user.id)).get()
  if (!row) return { ok: false, code: 'session_ended', error: 'Your session has ended. Sign in again.' }

  const enrolling = !row.totp_confirmed_at
  const secret = enrolling ? row.totp_pending_secret : row.totp_secret
  if (!secret) return { ok: false, code: 'not_started', error: 'Start two-factor setup again.' }
  const step = verifyTotp(secret, code, row.totp_last_step)
  if (step === null) return { ok: false, code: 'invalid_code', error: 'That code did not match. Check the time on your phone and try again.' }

  const now = iso()
  db.update(users)
    .set(enrolling ? { totp_secret: secret, totp_pending_secret: null, totp_confirmed_at: now, totp_last_step: step } : { totp_last_step: step })
    .where(eq(users.id, user.id))
    .run()
  if (enrolling) await audit({ id: user.id, email: user.email }, 'auth.mfa_enrolled', 'staff', user.id)
  return { ok: true, enrolled: enrolling }
}
