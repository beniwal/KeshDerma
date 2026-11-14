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
import { checkPassword, hashPassword, passwordSchema } from '@/lib/auth/password'
import { consumeAuthLink, peekAuthLink, sendPasswordLink } from '@/lib/auth/links'
import { newTotpSecret, totpQrDataUrl, totpUri, verifyTotp } from '@/lib/auth/totp'
import { getStaff } from '@/lib/auth/staff'

function safeNext(next: string): string {
  return next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin'
}

export async function signIn(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, 'email').toLowerCase()
  const password = str(fd, 'password')
  const next = safeNext(str(fd, 'next') || '/admin')
  if (!email || !password) return failure('Enter your email and password.')

  const ip = await clientIp()
  if (!(await rateLimit('admin-login', `${ip}:${email}`, 8, 900))) {
    return failure('Too many sign-in attempts. Wait 15 minutes and try again.')
  }

  const user = db.select().from(users).where(eq(users.email, email)).get()
  if (!checkPassword(password, user?.password_hash) || !user) return failure('Email or password is incorrect.')

  const member = db.select({ active: staff.active }).from(staff).where(eq(staff.user_id, user.id)).get()
  if (!member?.active) return failure('This account does not have admin access.')

  db.update(users).set({ last_sign_in_at: iso() }).where(eq(users.id, user.id)).run()
  // Two-factor, when the account has it, raises the session to aal2 on the next screen.
  await createSession({ uid: user.id, aal: 'aal1' })
  await audit({ id: user.id, email }, 'auth.sign_in', 'staff', user.id)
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
  const member = db
    .select({ id: users.id, active: staff.active })
    .from(users)
    .innerJoin(staff, eq(staff.user_id, users.id))
    .where(eq(users.email, email))
    .get()
  if (member?.active) await sendPasswordLink(member.id, email, 'reset')
  // Same response whether or not the address exists, to avoid account enumeration.
  return success('If that email belongs to a staff account, a reset link is on its way.')
}

/** Choose a password from an invitation or reset link (the token comes from the link). */
export async function setPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const token = str(fd, 'token')
  const password = str(fd, 'password')
  const confirm = str(fd, 'confirm')
  if (!peekAuthLink(token)) return failure('This link has expired or was already used. Ask for a new one.')
  const parsed = passwordSchema.safeParse(password)
  if (!parsed.success) return failure(parsed.error.issues[0].message, { password: parsed.error.issues[0].message })
  if (password !== confirm) return failure('The two passwords do not match.', { confirm: 'Does not match.' })

  const link = consumeAuthLink(token)
  if (!link) return failure('This link has expired or was already used. Ask for a new one.')
  const user = db.select({ email: users.email }).from(users).where(eq(users.id, link.userId)).get()
  if (!user) return failure('This account no longer exists.')
  const now = iso()
  db.update(users).set({ password_hash: hashPassword(password), password_changed_at: now, last_sign_in_at: now }).where(eq(users.id, link.userId)).run()
  await audit({ id: link.userId, email: user.email }, 'auth.set_password', 'staff', link.userId)
  await createSession({ uid: link.userId, aal: 'aal1' })
  redirect('/admin')
}

export type MfaEnrollment = { qr: string; secret: string } | { error: string }

/** Start (or restart) two-factor enrolment for the signed-in user: a new secret and its QR code. */
export async function startMfaEnrollment(): Promise<MfaEnrollment> {
  const user = await getStaff()
  if (!user) return { error: 'Your session has ended. Sign in again.' }
  if (user.hasVerifiedFactor) return { error: 'Two-factor sign-in is already set up for this account.' }
  const secret = newTotpSecret()
  db.update(users).set({ totp_pending_secret: secret }).where(eq(users.id, user.id)).run()
  return { qr: await totpQrDataUrl(totpUri(secret, user.email)), secret }
}

/**
 * Check a 6-digit code: against the confirmed secret (sign-in), or against the pending one
 * (enrolment, which then becomes the confirmed secret). Success raises the session to aal2.
 */
export async function verifyMfaCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getStaff()
  if (!user) return { ok: false, error: 'Your session has ended. Sign in again.' }
  if (!(await rateLimit('admin-mfa', user.id, 10, 900))) {
    return { ok: false, error: 'Too many attempts. Wait 15 minutes and try again.' }
  }
  const row = db.select().from(users).where(eq(users.id, user.id)).get()
  if (!row) return { ok: false, error: 'Your session has ended. Sign in again.' }

  const enrolling = !row.totp_confirmed_at
  const secret = enrolling ? row.totp_pending_secret : row.totp_secret
  if (!secret) return { ok: false, error: 'Start two-factor setup again.' }
  const step = verifyTotp(secret, code, row.totp_last_step)
  if (step === null) return { ok: false, error: 'That code did not match. Check the time on your phone and try again.' }

  const now = iso()
  db.update(users)
    .set(enrolling ? { totp_secret: secret, totp_pending_secret: null, totp_confirmed_at: now, totp_last_step: step } : { totp_last_step: step })
    .where(eq(users.id, user.id))
    .run()
  if (enrolling) await audit({ id: user.id, email: user.email }, 'auth.mfa_enrolled', 'staff', user.id)
  await createSession({ uid: user.id, aal: 'aal2' })
  return { ok: true }
}
