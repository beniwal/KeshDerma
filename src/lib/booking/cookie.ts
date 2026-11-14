import 'server-only'
import { cookies } from 'next/headers'
import { appointmentIdForToken } from './tokens'
import { loadAppointment, type AppointmentContext } from './notices'

/**
 * After booking, the browser keeps the manage token in an httpOnly cookie so the payment and
 * confirmation pages can show full details without putting the token in a URL (where it would
 * end up in history and server logs). Another device sees only a minimal confirmation.
 */
const NAME = 'kd_bk'

export async function setBookingCookie(ref: string, token: string): Promise<void> {
  ;(await cookies()).set(NAME, `${ref}.${token}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
}

export async function readBookingCookie(): Promise<{ ref: string; token: string } | null> {
  const raw = (await cookies()).get(NAME)?.value
  if (!raw) return null
  const dot = raw.indexOf('.')
  if (dot < 1) return null
  return { ref: raw.slice(0, dot), token: raw.slice(dot + 1) }
}

/** The booking this browser just made, if `ref` matches it. */
export async function bookingFromCookie(ref: string | null | undefined): Promise<{ ctx: AppointmentContext; token: string } | null> {
  if (!ref || !/^[A-Z0-9]{6,12}$/.test(ref)) return null
  const c = await readBookingCookie()
  if (!c || c.ref !== ref) return null
  const id = await appointmentIdForToken(c.token)
  if (!id) return null
  const ctx = await loadAppointment(id)
  if (!ctx || ctx.appt.ref !== ref) return null
  return { ctx, token: c.token }
}
