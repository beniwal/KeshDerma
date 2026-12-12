import 'server-only'
import { eq } from 'drizzle-orm'
import { db, patients } from '@/lib/db'
import { can, loadStaff, needsMfa, type LoadedStaff, type Permission, type StaffUser } from '@/lib/auth/staff-core'
import { getAppSession, sessionEndReason, staffForSession, startAppSession, touchAppSession, type AppSession } from '@/lib/auth/app-sessions'
import type { StaffProfile, TokenPair } from './contract/auth'
import type { PatientProfile } from './contract/patient'
import type { Device } from './contract/common'
import { ApiError } from './http'
import { tokenPair, verifyAccessToken, verifyMfaTicket } from './tokens'

/**
 * Bearer-token authentication for /api/v1. The admin panel's cookie is never accepted here, so
 * these endpoints need no CSRF protection.
 */
function bearer(h: Headers): string | null {
  const value = h.get('authorization')
  const match = value && /^Bearer\s+(\S+)$/i.exec(value)
  return match ? match[1] : null
}

const signedOut = () => new ApiError(401, 'session_revoked', 'You have been signed out. Sign in again.')

/**
 * The staff member making this request, with their session. Applies the admin panel's rules:
 * active login, no password change since sign-in, two-factor where required, and the permission.
 */
export async function authenticateStaff(h: Headers, permission: Permission | undefined, appVersion: string | null): Promise<{ staff: LoadedStaff; session: AppSession }> {
  const token = bearer(h)
  if (!token) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.')
  const claims = await verifyAccessToken(token)
  if (claims === 'expired') throw new ApiError(401, 'token_expired', 'Your session needs refreshing.')
  if (!claims || claims.st !== 'staff') throw new ApiError(401, 'unauthenticated', 'Sign in to continue.')

  const session = await getAppSession(claims.sid)
  if (!session || session.user_id !== claims.sub || sessionEndReason(session)) throw signedOut()
  const staff = await staffForSession(session)
  if (!staff) throw signedOut()
  // E.g. two-factor was set up on the website after this phone signed in: sign in again to verify.
  if (await needsMfa(staff)) throw new ApiError(403, 'mfa_required', 'Sign in again to confirm with your authenticator app.')
  if (permission && !can(staff, permission)) throw new ApiError(403, 'forbidden', 'Your role does not allow this.')

  await touchAppSession(session, appVersion)
  return { staff, session }
}

/** The staff member a two-factor ticket was issued to, if the ticket is valid and the login still is. */
export async function staffFromMfaTicket(ticket: string): Promise<LoadedStaff> {
  const claims = await verifyMfaTicket(ticket)
  const staff = claims && (await loadStaff(claims.userId, { aal: 'aal1', issuedAt: claims.issuedAt }))
  if (!staff) throw new ApiError(401, 'mfa_ticket_invalid', 'This sign-in has expired. Enter your email and password again.')
  return staff
}

export function staffProfile(user: StaffUser): StaffProfile {
  return { id: user.id, email: user.email, full_name: user.fullName, role: user.role, doctor_id: user.doctorId }
}

/** Signs this install in to the admin app. */
export async function issueStaffSession(user: StaffUser, aal: 'aal1' | 'aal2', device: Device, appVersion: string | null): Promise<{ tokens: TokenPair; user: StaffProfile }> {
  const { session, refreshToken } = await startAppSession(
    { type: 'staff', userId: user.id, aal },
    'admin',
    { installId: device.install_id, name: device.name, platform: device.platform, appVersion },
  )
  return { tokens: await tokenPair(session, refreshToken), user: staffProfile(user) }
}

// ----------------------------------------------------------------------------- patients

export type PatientRow = typeof patients.$inferSelect

/** The patient making this request, with their session. A deleted account is signed out. */
export async function authenticatePatient(h: Headers, appVersion: string | null): Promise<{ patient: PatientRow; session: AppSession }> {
  const token = bearer(h)
  if (!token) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.')
  const claims = await verifyAccessToken(token)
  if (claims === 'expired') throw new ApiError(401, 'token_expired', 'Your session needs refreshing.')
  if (!claims || claims.st !== 'patient') throw new ApiError(401, 'unauthenticated', 'Sign in to continue.')
  const session = await getAppSession(claims.sid)
  if (!session || session.patient_id !== claims.sub || sessionEndReason(session)) throw signedOut()
  const [patient] = await db.select().from(patients).where(eq(patients.id, claims.sub))
  if (!patient || patient.deleted_at) throw signedOut()
  await touchAppSession(session, appVersion)
  return { patient, session }
}

export function patientProfile(p: PatientRow): PatientProfile {
  return { id: p.id, name: p.name, phone: p.phone, email: p.email, locale: p.locale }
}

/** Signs this install in to the patient app. */
export async function issuePatientSession(patient: PatientRow, device: Device, appVersion: string | null): Promise<{ tokens: TokenPair; patient: PatientProfile }> {
  const { session, refreshToken } = await startAppSession(
    { type: 'patient', patientId: patient.id },
    'patient',
    { installId: device.install_id, name: device.name, platform: device.platform, appVersion },
  )
  return { tokens: await tokenPair(session, refreshToken), patient: patientProfile(patient) }
}
