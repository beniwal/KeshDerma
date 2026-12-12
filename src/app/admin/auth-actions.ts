'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, staff, users } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { audit } from '@/lib/audit'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'
import { createSession, deleteSession } from '@/lib/auth/session'
import { hashPassword, passwordSchema } from '@/lib/auth/password'
import { consumeAuthLink, peekAuthLink, sendPasswordLink } from '@/lib/auth/links'
import { totpQrDataUrl } from '@/lib/auth/totp'
import { getStaff } from '@/lib/auth/staff'
import { verifyStaffPassword } from '@/lib/auth/sign-in'
import { beginMfaEnrollment, checkMfaCode } from '@/lib/auth/mfa'
import { revokeStaffAppSessions } from '@/lib/auth/app-sessions'
import { safeNext } from '@/lib/auth/next-path'
import { runAfter } from '@/lib/after'

export async function signIn(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, 'email').toLowerCase()
  const password = str(fd, 'password')
  const next = safeNext(str(fd, 'next') || '/admin')
  if (!email || !password) return failure('Enter your email and password.')

  const result = await verifyStaffPassword(email, password, await clientIp())
  if (!result.ok) return failure(result.message)
  // Two-factor, when the account has it, raises the session to aal2 on the next screen.
  await createSession({ uid: result.userId, aal: 'aal1' })
  redirect(next)
}

export async function signOut(): Promise<void> {
  await deleteSession()
  redirect('/admin/login')
}

export async function requestPasswordReset(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, 'email').toLowerCase()
  if (!z.email().safeParse(email).success) return failure('Enter a valid email address.')
  const ip = await clientIp()
  if (!(await rateLimit('admin-reset', ip, 5, 3600))) return failure('Too many requests. Try again later.')
  // Per address too, so nobody can flood a staff inbox (each email also cancels the last link).
  if (!(await rateLimit('admin-reset-account', email, 3, 3600))) return failure('Too many requests. Try again later.')
  const [member] = await db
    .select({ id: users.id, active: staff.active })
    .from(users)
    .innerJoin(staff, eq(staff.user_id, users.id))
    .where(eq(users.email, email))
  // Sent after the response: waiting for the mail server only for real accounts would let the
  // response time reveal which addresses are staff logins.
  if (member?.active) runAfter('password reset email', () => sendPasswordLink(member.id, email, 'reset'))
  // Same response whether or not the address exists, to avoid account enumeration.
  return success('If that email belongs to a staff account, a reset link is on its way.')
}

/** Choose a password from an invitation or reset link (the token comes from the link). */
export async function setPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const token = str(fd, 'token')
  const password = str(fd, 'password')
  const confirm = str(fd, 'confirm')
  if (!(await peekAuthLink(token))) return failure('This link has expired or was already used. Ask for a new one.')
  const parsed = passwordSchema.safeParse(password)
  if (!parsed.success) return failure(parsed.error.issues[0].message, { password: parsed.error.issues[0].message })
  if (password !== confirm) return failure('The two passwords do not match.', { confirm: 'Does not match.' })

  const link = await consumeAuthLink(token)
  if (!link) return failure('This link has expired or was already used. Ask for a new one.')
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, link.userId))
  if (!user) return failure('This account no longer exists.')
  const now = iso()
  await db.update(users).set({ password_hash: hashPassword(password), password_changed_at: now, last_sign_in_at: now }).where(eq(users.id, link.userId))
  // Older sessions are refused anyway (password_changed_at); ending them also clears the devices list.
  await revokeStaffAppSessions(link.userId, 'password_changed')
  await audit({ id: link.userId, email: user.email }, 'auth.set_password', 'staff', link.userId)
  await createSession({ uid: link.userId, aal: 'aal1' })
  redirect('/admin')
}

export type MfaEnrollment = { qr: string; secret: string } | { error: string }

/** Start (or restart) two-factor enrolment for the signed-in user: a new secret and its QR code. */
export async function startMfaEnrollment(): Promise<MfaEnrollment> {
  const user = await getStaff()
  if (!user) return { error: 'Your session has ended. Sign in again.' }
  const started = await beginMfaEnrollment(user)
  if (!started.ok) return { error: started.error }
  return { qr: await totpQrDataUrl(started.uri), secret: started.secret }
}

/**
 * Check a 6-digit code: against the confirmed secret (sign-in), or against the pending one
 * (enrolment, which then becomes the confirmed secret). Success raises the session to aal2.
 */
export async function verifyMfaCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getStaff()
  if (!user) return { ok: false, error: 'Your session has ended. Sign in again.' }
  const checked = await checkMfaCode(user, code)
  if (!checked.ok) return { ok: false, error: checked.error }
  await createSession({ uid: user.id, aal: 'aal2' })
  return { ok: true }
}
