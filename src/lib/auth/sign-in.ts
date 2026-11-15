import 'server-only'
import { eq } from 'drizzle-orm'
import { db, staff, users } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { rateLimit } from '@/lib/security/guard'
import { audit } from '@/lib/audit'
import { checkPassword } from './password'

export type StaffSignIn =
  | { ok: true; userId: string; email: string }
  | { ok: false; code: 'rate_limited' | 'invalid_credentials' | 'no_access'; message: string }

/**
 * Checks a staff email and password (the admin panel and the admin app). On success it records
 * the sign-in; the caller then starts a cookie session or an app session. Rate limited per IP and
 * email, shared by both, so switching between them gives no extra attempts.
 */
export async function verifyStaffPassword(email: string, password: string, ip: string, via: 'web' | 'app' = 'web'): Promise<StaffSignIn> {
  if (!(await rateLimit('admin-login', `${ip}:${email}`, 8, 900))) {
    return { ok: false, code: 'rate_limited', message: 'Too many sign-in attempts. Wait 15 minutes and try again.' }
  }

  const user = db.select().from(users).where(eq(users.email, email)).get()
  if (!checkPassword(password, user?.password_hash) || !user) {
    return { ok: false, code: 'invalid_credentials', message: 'Email or password is incorrect.' }
  }

  const member = db.select({ active: staff.active }).from(staff).where(eq(staff.user_id, user.id)).get()
  if (!member?.active) return { ok: false, code: 'no_access', message: 'This account does not have admin access.' }

  db.update(users).set({ last_sign_in_at: iso() }).where(eq(users.id, user.id)).run()
  await audit({ id: user.id, email }, 'auth.sign_in', 'staff', user.id, via === 'app' ? { after: { via } } : {})
  return { ok: true, userId: user.id, email }
}
