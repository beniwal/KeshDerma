import 'server-only'
import { randomToken, sha256, signValue, verifySignedValue } from '@/lib/security/tokens'
import { serviceDb } from '@/lib/supabase/clients'
import { env } from '@/lib/env'

/**
 * Patient manage links.
 *
 * - The *primary* link carries a random 256-bit token created at booking time. Only its SHA-256 is
 *   stored (appointments.manage_token_hash); the raw token exists only in the patient's messages.
 * - Messages sent later by the system (payment confirmation, reminders, staff resends) cannot know
 *   the raw token, so they carry a *signed* token: HMAC("a~<appointment id>", expiry) with the app
 *   secret. It needs no storage and expires 30 days after the appointment.
 *
 * Raw tokens contain no "."; signed tokens always do, which is how the two are told apart.
 * Never log either form.
 */

export function newManageToken(): { token: string; hash: string } {
  const token = randomToken()
  return { token, hash: sha256(token) }
}

export function signedManageToken(appointmentId: string, startAt: string): string {
  const until = Date.parse(startAt) + 30 * 86_400_000
  const ttl = Math.max(86_400, Math.floor((until - Date.now()) / 1000))
  return signValue(`a~${appointmentId}`, ttl)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Follow reschedules forward so old links always open the latest version of the booking. */
export async function latestInChain(appointmentId: string): Promise<string> {
  const db = serviceDb()
  let current = appointmentId
  for (let i = 0; i < 10; i++) {
    const { data } = await db
      .from('appointments')
      .select('id')
      .eq('rescheduled_from', current)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!data) break
    current = data.id
  }
  return current
}

/** Resolve a manage token (raw or signed) to an appointment id, or null. */
export async function appointmentIdForToken(token: string): Promise<string | null> {
  if (!token || token.length > 200) return null
  if (token.includes('.')) {
    const payload = verifySignedValue(token)
    if (!payload?.startsWith('a~')) return null
    const id = payload.slice(2)
    if (!UUID.test(id)) return null
    return latestInChain(id)
  }
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null
  const { data } = await serviceDb().from('appointments').select('id').eq('manage_token_hash', sha256(token)).maybeSingle()
  return data?.id ?? null
}

/** Stable calendar UID across reschedules (the token hash moves with the booking). Not a secret. */
export function icsUidFor(appt: { id: string; manage_token_hash: string | null }): string {
  const host = new URL(env.siteUrl).hostname || 'keshderma.clinic'
  return `${(appt.manage_token_hash ?? appt.id.replace(/-/g, '')).slice(0, 32)}@${host}`
}
