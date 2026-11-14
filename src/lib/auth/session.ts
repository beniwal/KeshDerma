import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'

/**
 * Staff sessions: a signed (HS256) cookie holding the user id and whether this session has passed
 * two-factor ("aal2": authenticator assurance level 2). Verified on every request by
 * getStaff(), which also rejects sessions issued before the user's last password change.
 */
export const SESSION_COOKIE = 'kd_session'
const MAX_AGE_SECONDS = 60 * 60 * 12

export type Aal = 'aal1' | 'aal2'
export type SessionPayload = { uid: string; aal: Aal }

export function sessionKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET is not set')
    return new TextEncoder().encode('dev-only-insecure-session-secret-change-me')
  }
  return new TextEncoder().encode(secret)
}

export async function readSession(token: string | undefined): Promise<(SessionPayload & { issuedAt: number }) | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, sessionKey(), { algorithms: ['HS256'] })
    if (typeof payload.uid !== 'string' || (payload.aal !== 'aal1' && payload.aal !== 'aal2')) return null
    return { uid: payload.uid, aal: payload.aal, issuedAt: payload.iat ?? 0 }
  } catch {
    return null
  }
}

/** Sets the session cookie. Call from a server action or route handler. */
export async function createSession(payload: SessionPayload): Promise<void> {
  const token = await new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${MAX_AGE_SECONDS}s`).sign(sessionKey())
  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  })
}

export async function deleteSession(): Promise<void> {
  ;(await cookies()).delete(SESSION_COOKIE)
}
