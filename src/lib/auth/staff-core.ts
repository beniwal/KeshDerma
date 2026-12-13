import 'server-only'
import { eq } from 'drizzle-orm'
import { db, staff, users, type STAFF_ROLES } from '@/lib/db'
import type { Conn } from '@/lib/db/connection'
import { env } from '@/lib/env'

/**
 * Who a staff member is and what they may do, with no dependency on cookies or redirects, so the
 * admin panel (session cookie, ./staff.ts) and the mobile API (Bearer tokens, src/lib/api/v1) share
 * one set of rules.
 */
export type StaffRole = (typeof STAFF_ROLES)[number]

export type StaffUser = {
  id: string
  email: string
  fullName: string
  role: StaffRole
  doctorId: string | null
  aal: 'aal1' | 'aal2'
}

export type LoadedStaff = StaffUser & { hasVerifiedFactor: boolean }

/**
 * Module permissions: the role matrix. Doctors see only their own schedule, patients and payments;
 * queries that list those filter by `doctorScope(user)`.
 */
export const PERMISSIONS = {
  dashboard: ['owner', 'doctor', 'reception'],
  appointments: ['owner', 'doctor', 'reception'],
  patients: ['owner', 'doctor', 'reception'],
  schedule: ['owner', 'doctor', 'reception'],
  scheduleEdit: ['owner', 'doctor'],
  services: ['owner', 'reception'],
  servicesEdit: ['owner'],
  payments: ['owner', 'doctor', 'reception'],
  paymentsEdit: ['owner', 'reception'],
  refunds: ['owner'],
  content: ['owner', 'doctor', 'editor'],
  // Signing off medical copy as reviewed by the doctor.
  contentReview: ['owner', 'doctor'],
  feedback: ['owner', 'doctor', 'reception', 'editor'],
  results: ['owner', 'doctor'],
  enquiries: ['owner', 'doctor', 'reception'],
  enquiriesEdit: ['owner', 'reception'],
  notifications: ['owner', 'doctor', 'reception'],
  settings: ['owner'],
} as const satisfies Record<string, readonly StaffRole[]>

export type Permission = keyof typeof PERMISSIONS

export function can(user: Pick<StaffUser, 'role'>, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly StaffRole[]).includes(user.role)
}

/**
 * The active staff member behind a session, or null when the login is deactivated, gone, or the
 * session was issued before the last password change. `issuedAt` is in seconds. Pass `conn` when
 * called inside a transaction.
 */
export async function loadStaff(uid: string, session: { aal: 'aal1' | 'aal2'; issuedAt: number }, conn: Conn = db): Promise<LoadedStaff | null> {
  const [row] = await conn
    .select({
      email: staff.email,
      full_name: staff.full_name,
      role: staff.role,
      doctor_id: staff.doctor_id,
      active: staff.active,
      password_changed_at: users.password_changed_at,
      totp_confirmed_at: users.totp_confirmed_at,
    })
    .from(staff)
    .innerJoin(users, eq(users.id, staff.user_id))
    .where(eq(staff.user_id, uid))
  if (!row || !row.active) return null
  // A password change signs out every session issued before it.
  if (row.password_changed_at && session.issuedAt < Math.floor(Date.parse(row.password_changed_at) / 1000)) return null
  return {
    id: uid,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    doctorId: row.doctor_id,
    // An owner resetting someone's two-factor takes effect at once, even for a verified session.
    aal: session.aal === 'aal2' && row.totp_confirmed_at ? 'aal2' : 'aal1',
    hasVerifiedFactor: Boolean(row.totp_confirmed_at),
  }
}

/**
 * For lists of appointments, patients and payments: the doctor whose records this user may see,
 * or null for roles that see everything. A doctor without a linked doctor profile sees nothing.
 */
export function doctorScope(user: Pick<StaffUser, 'role' | 'doctorId'>): { doctorId: string } | null {
  if (user.role !== 'doctor') return null
  return { doctorId: user.doctorId ?? '00000000-0000-0000-0000-000000000000' }
}

/** Whether this user must complete two-factor before using the admin panel or the admin app. */
export async function needsMfa(user: LoadedStaff): Promise<'verify' | 'enroll' | null> {
  if (user.aal === 'aal2') return null
  if (user.hasVerifiedFactor) return 'verify' // has a factor, must verify this session
  if (user.role === 'owner' && env.requireOwnerMfa) return 'enroll'
  return null
}
