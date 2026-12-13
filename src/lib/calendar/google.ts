import 'server-only'
import { createHash, createSign } from 'node:crypto'
import { getGoogleConfig, googleCalendarConfigured } from '@/lib/integration-settings'

/**
 * Google Calendar sync through a service account (no user OAuth screens).
 * The service account is set in Admin → Settings → Integrations → Google. The doctor shares their
 * calendar with the service-account email ("Make changes to events") and enters the calendar id
 * in Admin → Schedule.
 *
 * Every function is a no-op without credentials or a calendar id, and none of them ever throws:
 * calendar problems are logged and must never block or fail a booking.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/calendar'
const API = 'https://www.googleapis.com/calendar/v3'
const TIMEOUT_MS = 4000

// Keyed by the service account, so changing it in admin takes effect at once.
let tokenCache: { account: string; token: string; expiresAt: number } | null = null
const busyCache = new Map<string, { at: number; ranges: BusyInterval[] }>()
const BUSY_TTL_MS = 60_000

export type BusyInterval = { start: string; end: string }

const b64url = (input: string | Buffer) => Buffer.from(input).toString('base64url')

/** Signed RS256 JWT assertion for the OAuth 2.0 JWT bearer grant. Exported for tests. */
export function signServiceAccountJwt(email: string, privateKeyPem: string, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }))
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  signer.end()
  return `${header}.${claims}.${signer.sign(privateKeyPem).toString('base64url')}`
}

type TokenResult = { ok: true; token: string; expiresIn: number } | { ok: false; error: string }

/** Exchange the service account's signed assertion for an access token. */
async function requestToken(email: string, privateKeyPem: string): Promise<TokenResult> {
  try {
    const assertion = signServiceAccountJwt(email, privateKeyPem)
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
    if (!res.ok || !json.access_token) return { ok: false, error: json.error_description ?? json.error ?? `HTTP ${res.status}` }
    return { ok: true, token: json.access_token, expiresIn: json.expires_in ?? 3600 }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

async function accessToken(): Promise<string | null> {
  const google = await getGoogleConfig()
  if (!(await googleCalendarConfigured(google))) return null
  const now = Date.now()
  const account = createHash('sha256').update(`${google.serviceAccountEmail}\n${google.serviceAccountKey}`).digest('hex')
  if (tokenCache && tokenCache.account === account && tokenCache.expiresAt - 60_000 > now) return tokenCache.token
  const result = await requestToken(google.serviceAccountEmail, google.serviceAccountKey)
  if (!result.ok) {
    console.error('[calendar] token request failed', result.error)
    return null
  }
  tokenCache = { account, token: result.token, expiresAt: now + result.expiresIn * 1000 }
  return tokenCache.token
}

/**
 * Admin "Check": signs in as the service account and, for each calendar ID given, checks the
 * account can see that calendar (it has been shared with the service account email).
 */
export async function checkServiceAccount(
  email: string,
  privateKeyPem: string,
  calendarIds: string[] = [],
): Promise<{ ok: boolean; error?: string; calendars: { id: string; ok: boolean; error?: string }[] }> {
  const token = await requestToken(email, privateKeyPem)
  if (!token.ok) return { ok: false, error: token.error, calendars: [] }
  const calendars = await Promise.all(
    calendarIds.map(async (id) => {
      try {
        const res = await api(`/calendars/${encodeURIComponent(id)}`, { method: 'GET', token: token.token })
        if (res.ok) return { id, ok: true }
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
        return { id, ok: false, error: json.error?.message ?? `HTTP ${res.status}` }
      } catch (err) {
        return { id, ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }),
  )
  return { ok: calendars.every((c) => c.ok), calendars }
}

async function api(path: string, init: RequestInit & { token: string }): Promise<Response> {
  const { token, ...rest } = init
  return fetch(`${API}${path}`, {
    ...rest,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(rest.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}

/** Busy ranges in the doctor's calendar (cached for a minute per range). Empty on any problem. */
export async function freeBusy(calendarId: string | null | undefined, from: Date, to: Date): Promise<BusyInterval[]> {
  if (!calendarId || !(await googleCalendarConfigured())) return []
  const key = `${calendarId}|${from.toISOString()}|${to.toISOString()}`
  const hit = busyCache.get(key)
  if (hit && Date.now() - hit.at < BUSY_TTL_MS) return hit.ranges
  const token = await accessToken()
  if (!token) return []
  try {
    const res = await api('/freeBusy', {
      token,
      method: 'POST',
      body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), timeZone: 'Asia/Kolkata', items: [{ id: calendarId }] }),
    })
    const json = (await res.json()) as { calendars?: Record<string, { busy?: BusyInterval[]; errors?: unknown[] }> }
    if (!res.ok) {
      console.error('[calendar] freeBusy failed', res.status)
      return []
    }
    const cal = json.calendars?.[calendarId]
    if (cal?.errors?.length) console.error('[calendar] freeBusy calendar errors', JSON.stringify(cal.errors))
    const ranges = cal?.busy ?? []
    busyCache.set(key, { at: Date.now(), ranges })
    if (busyCache.size > 200) busyCache.delete(busyCache.keys().next().value!)
    return ranges
  } catch (err) {
    console.error('[calendar] freeBusy error', err instanceof Error ? err.message : err)
    return []
  }
}

export type CalendarAppointment = {
  id: string
  ref: string
  startAt: string
  endAt: string
  mode: 'in_clinic' | 'video'
  calendarId: string | null | undefined
  googleEventId: string | null | undefined
  patientName: string
  patientPhone: string
  serviceName: string
  location: string
  adminUrl: string
}

/** Deterministic event id (base32hex alphabet) so retries never create duplicates. */
export function eventIdFor(appointmentId: string): string {
  return `kd${appointmentId.replace(/-/g, '').toLowerCase()}`
}

/** Create or update the doctor's calendar event. Returns the Google event id, or null when skipped/failed. */
export async function upsertEvent(appt: CalendarAppointment): Promise<string | null> {
  if (!appt.calendarId || !(await googleCalendarConfigured())) return null
  const token = await accessToken()
  if (!token) return null
  const cal = encodeURIComponent(appt.calendarId)
  const id = appt.googleEventId || eventIdFor(appt.id)
  // Patient name and phone only: no clinical notes leave the clinic system.
  const body = {
    summary: `${appt.patientName} · ${appt.serviceName}${appt.mode === 'video' ? ' (video)' : ''}`,
    description: `Ref ${appt.ref}\nPhone ${appt.patientPhone}\n${appt.adminUrl}`,
    location: appt.mode === 'video' ? 'Video consultation' : appt.location,
    start: { dateTime: appt.startAt, timeZone: 'Asia/Kolkata' },
    end: { dateTime: appt.endAt, timeZone: 'Asia/Kolkata' },
    status: 'confirmed',
    extendedProperties: { private: { appointmentId: appt.id, ref: appt.ref } },
  }
  try {
    let res = await api(`/calendars/${cal}/events/${encodeURIComponent(id)}`, { token, method: 'PATCH', body: JSON.stringify(body) })
    if (res.status === 404 || res.status === 410) {
      res = await api(`/calendars/${cal}/events`, { token, method: 'POST', body: JSON.stringify({ id, ...body }) })
    }
    if (!res.ok) {
      console.error('[calendar] upsert failed', res.status, appt.ref)
      return null
    }
    const json = (await res.json()) as { id?: string }
    return json.id ?? id
  } catch (err) {
    console.error('[calendar] upsert error', appt.ref, err instanceof Error ? err.message : err)
    return null
  }
}

/** Remove (cancel) the doctor's calendar event. */
export async function deleteEvent(calendarId: string | null | undefined, eventId: string | null | undefined): Promise<boolean> {
  if (!calendarId || !eventId || !(await googleCalendarConfigured())) return false
  const token = await accessToken()
  if (!token) return false
  try {
    const res = await api(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
      token,
      method: 'DELETE',
    })
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      console.error('[calendar] delete failed', res.status)
      return false
    }
    return true
  } catch (err) {
    console.error('[calendar] delete error', err instanceof Error ? err.message : err)
    return false
  }
}
