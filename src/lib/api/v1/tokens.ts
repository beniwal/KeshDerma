import 'server-only'
import { createHmac } from 'node:crypto'
import { SignJWT, errors, jwtVerify } from 'jose'
import { sessionKey } from '@/lib/auth/session'
import { refreshExpiresAt, type AppSession } from '@/lib/auth/app-sessions'
import type { TokenPair } from './contract/auth'

/**
 * Access tokens (15 minutes) and two-factor tickets (5 minutes) for the mobile apps, as HS256
 * JWTs. They use their own key, derived from SESSION_SECRET, so an app token can never be replayed
 * as the admin panel's session cookie, or the cookie as an app token.
 */
export const ACCESS_TOKEN_TTL = 15 * 60
const MFA_TICKET_TTL = 5 * 60
const ACCESS_AUDIENCE = 'kd-app'
const MFA_AUDIENCE = 'kd-app-mfa'
const REGISTER_AUDIENCE = 'kd-app-register'
const REGISTER_TICKET_TTL = 15 * 60

function appKey(): Uint8Array {
  return createHmac('sha256', sessionKey()).update('kd-app-access-v1').digest()
}

export type AccessClaims = { sub: string; st: 'staff' | 'patient'; sid: string; iat: number }

export async function signAccessToken(s: Pick<AppSession, 'id' | 'subject_type' | 'user_id' | 'patient_id'>): Promise<string> {
  return new SignJWT({ st: s.subject_type, sid: s.id })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject((s.subject_type === 'staff' ? s.user_id : s.patient_id)!)
    .setAudience(ACCESS_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL}s`)
    .sign(appKey())
}

/** The token's claims, 'expired' (the app should refresh), or null when it is not a valid app token. */
export async function verifyAccessToken(token: string): Promise<AccessClaims | 'expired' | null> {
  try {
    const { payload } = await jwtVerify(token, appKey(), { algorithms: ['HS256'], audience: ACCESS_AUDIENCE })
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || (payload.st !== 'staff' && payload.st !== 'patient')) return null
    return { sub: payload.sub, st: payload.st, sid: payload.sid, iat: payload.iat ?? 0 }
  } catch (err) {
    return err instanceof errors.JWTExpired ? 'expired' : null
  }
}

/** Proof that a staff member passed the password step, for the two-factor step that follows. */
export async function signMfaTicket(userId: string): Promise<string> {
  return new SignJWT({ purpose: 'mfa' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setAudience(MFA_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${MFA_TICKET_TTL}s`)
    .sign(appKey())
}

export async function verifyMfaTicket(ticket: string): Promise<{ userId: string; issuedAt: number } | null> {
  try {
    const { payload } = await jwtVerify(ticket, appKey(), { algorithms: ['HS256'], audience: MFA_AUDIENCE })
    if (typeof payload.sub !== 'string' || payload.purpose !== 'mfa') return null
    return { userId: payload.sub, issuedAt: payload.iat ?? 0 }
  } catch {
    return null
  }
}

/** Proof that a new patient verified their phone, for the sign-up step that follows. */
export async function signRegistrationTicket(phone: string): Promise<string> {
  return new SignJWT({ purpose: 'register' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(phone)
    .setAudience(REGISTER_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${REGISTER_TICKET_TTL}s`)
    .sign(appKey())
}

export async function verifyRegistrationTicket(ticket: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(ticket, appKey(), { algorithms: ['HS256'], audience: REGISTER_AUDIENCE })
    return typeof payload.sub === 'string' && payload.purpose === 'register' ? payload.sub : null
  } catch {
    return null
  }
}

export async function tokenPair(session: AppSession, refreshToken: string): Promise<TokenPair> {
  return {
    token_type: 'Bearer',
    access_token: await signAccessToken(session),
    access_expires_in: ACCESS_TOKEN_TTL,
    refresh_token: refreshToken,
    refresh_expires_at: refreshExpiresAt(session),
  }
}
