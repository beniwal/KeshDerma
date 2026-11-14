'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { sessionDb, serviceDb } from '@/lib/supabase/clients'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { env } from '@/lib/env'
import { audit } from '@/lib/audit'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'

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

  const db = await sessionDb()
  const { data, error } = await db.auth.signInWithPassword({ email, password })
  if (error || !data.user) return failure('Email or password is incorrect.')

  const { data: staff } = await db.from('staff').select('active, role').eq('user_id', data.user.id).maybeSingle()
  if (!staff?.active) {
    await db.auth.signOut()
    return failure('This account does not have admin access.')
  }
  await audit({ id: data.user.id, email }, 'auth.sign_in', 'staff', data.user.id)
  redirect(next)
}

export async function signOut(): Promise<void> {
  const db = await sessionDb()
  await db.auth.signOut()
  redirect('/admin/login')
}

export async function requestPasswordReset(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, 'email').toLowerCase()
  if (!z.email().safeParse(email).success) return failure('Enter a valid email address.')
  const ip = await clientIp()
  if (!(await rateLimit('admin-reset', ip, 5, 3600))) return failure('Too many requests. Try again later.')
  const db = await sessionDb()
  await db.auth.resetPasswordForEmail(email, {
    redirectTo: `${env.siteUrl}/admin/auth/callback?next=/admin/set-password`,
  })
  // Same response whether or not the address exists, to avoid account enumeration.
  return success('If that email belongs to a staff account, a reset link is on its way.')
}

const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .regex(/[A-Za-z]/, 'Include a letter.')
  .regex(/\d/, 'Include a number.')

export async function setPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const password = str(fd, 'password')
  const confirm = str(fd, 'confirm')
  const parsed = passwordSchema.safeParse(password)
  if (!parsed.success) return failure(parsed.error.issues[0].message, { password: parsed.error.issues[0].message })
  if (password !== confirm) return failure('The two passwords do not match.', { confirm: 'Does not match.' })
  const db = await sessionDb()
  const { data: userData } = await db.auth.getUser()
  if (!userData.user) return failure('Your link has expired. Request a new one.')
  const { error } = await db.auth.updateUser({ password })
  if (error) return failure(error.message)
  await audit({ id: userData.user.id, email: userData.user.email ?? '' }, 'auth.set_password', 'staff', userData.user.id)
  redirect('/admin')
}

/** Used by the two-factor screen after a successful verify, to record it. */
export async function recordMfa(kind: 'enrolled' | 'verified'): Promise<void> {
  const db = await sessionDb()
  const { data } = await db.auth.getUser()
  if (!data.user) return
  if (kind === 'enrolled') {
    await audit({ id: data.user.id, email: data.user.email ?? '' }, 'auth.mfa_enrolled', 'staff', data.user.id)
  }
  // Touch the staff row so the dashboard can show "last verified" if needed.
  await serviceDb().from('staff').update({ updated_at: new Date().toISOString() }).eq('user_id', data.user.id)
}
