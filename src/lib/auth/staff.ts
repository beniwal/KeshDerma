import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect, forbidden } from 'next/navigation'
import { connection } from 'next/server'
import { SESSION_COOKIE, readSession } from './session'
import { can, loadStaff, needsMfa, type LoadedStaff, type Permission, type StaffUser } from './staff-core'

// The rules themselves live in ./staff-core.ts (shared with the mobile API); this file adds the
// admin panel's cookie session and redirects.
export { PERMISSIONS, can, doctorScope, needsMfa } from './staff-core'
export type { LoadedStaff, Permission, StaffRole, StaffUser } from './staff-core'

/**
 * Current staff member, or null. Reads the session cookie, so call it only in request-time code.
 * Deduplicated per request with React.cache.
 */
export const getStaff = cache(async (): Promise<LoadedStaff | null> => {
  // Admin is request-time only; mark it so before the session check reads the clock.
  await connection()
  const session = await readSession((await cookies()).get(SESSION_COOKIE)?.value)
  if (!session) return null
  return await loadStaff(session.uid, session)
})

/** Require a signed-in, active staff member who has passed two-factor where required. */
export async function requireStaff(): Promise<StaffUser> {
  const user = await getStaff()
  if (!user) redirect('/admin/login')
  const mfa = await needsMfa(user)
  if (mfa === 'verify') redirect('/admin/mfa')
  if (mfa === 'enroll') redirect('/admin/mfa?enroll=1')
  return user
}

/**
 * Require a permission. Pages get a 403 page; server actions should catch nothing and let the
 * framework render the forbidden boundary. Always call at the top of every admin server action.
 */
export async function requireRole(permission: Permission): Promise<StaffUser> {
  const user = await requireStaff()
  if (!can(user, permission)) forbidden()
  return user
}
