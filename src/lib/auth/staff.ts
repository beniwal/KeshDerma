import 'server-only'
import { cache } from 'react'
import { redirect, forbidden } from 'next/navigation'
import { connection } from 'next/server'
import { sessionDb } from '@/lib/supabase/clients'
import { env } from '@/lib/env'
import type { Database } from '@/lib/supabase/database.types'

export type StaffRole = Database['public']['Enums']['staff_role']

export type StaffUser = {
  id: string
  email: string
  fullName: string
  role: StaffRole
  doctorId: string | null
  aal: 'aal1' | 'aal2'
}

/**
 * Module permissions. Mirrors the role matrix in the plan and the RLS policies.
 * "own" means doctors see only their own schedule and patients (enforced by RLS).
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
 * Current staff member, or null. Reads the Supabase session from cookies, so call it only in
 * request-time code. Deduplicated per request with React.cache.
 */
export const getStaff = cache(async (): Promise<(StaffUser & { hasVerifiedFactor: boolean }) | null> => {
  // Admin is request-time only; mark it so before auth code reads the clock.
  await connection()
  const db = await sessionDb()
  const { data: userData } = await db.auth.getUser()
  const user = userData.user
  if (!user) return null
  const { data: staff } = await db
    .from('staff')
    .select('full_name, email, role, doctor_id, active')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!staff || !staff.active) return null
  // getClaims() verifies the JWT; its `aal` claim says whether this session passed two-factor.
  const { data: claimsData } = await db.auth.getClaims()
  const aal = claimsData?.claims?.aal === 'aal2' ? 'aal2' : 'aal1'
  const hasVerifiedFactor = (user.factors ?? []).some((f) => f.status === 'verified')
  return {
    id: user.id,
    email: staff.email,
    fullName: staff.full_name,
    role: staff.role,
    doctorId: staff.doctor_id,
    aal,
    hasVerifiedFactor,
  }
})

/** Whether this user must complete two-factor before using the admin panel. */
export async function needsMfa(user: StaffUser & { hasVerifiedFactor: boolean }): Promise<'verify' | 'enroll' | null> {
  if (user.aal === 'aal2') return null
  if (user.hasVerifiedFactor) return 'verify' // has a factor, must verify this session
  if (user.role === 'owner' && env.requireOwnerMfa) return 'enroll'
  return null
}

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
