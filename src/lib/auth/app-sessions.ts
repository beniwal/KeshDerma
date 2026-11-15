import 'server-only'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { db, app_sessions, staff, type APP_NAMES, type APP_PLATFORMS } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { randomToken, sha256 } from '@/lib/security/tokens'
import { loadStaff, type LoadedStaff } from './staff-core'

/**
 * Signed-in app installs (the admin app and the patient app). The app holds a long-lived refresh
 * token and swaps it for 15-minute access tokens (src/lib/api/v1/tokens.ts). Every refresh rotates
 * the refresh token; presenting an old one after the retry window means it was copied, so the
 * whole session is revoked.
 */
export type AppSession = typeof app_sessions.$inferSelect
export type AppName = (typeof APP_NAMES)[number]
export type AppPlatform = (typeof APP_PLATFORMS)[number]
export type AppDevice = { installId: string; name?: string | null; platform: AppPlatform; appVersion?: string | null }
export type AppSubject = { type: 'staff'; userId: string; aal: 'aal1' | 'aal2' } | { type: 'patient'; patientId: string }

/**
 * How long a session lasts without a refresh (idle) and at most (absolute). Staff phones hold
 * patient data, so staff sign in again at least monthly; a patient's expiry slides on each refresh.
 */
export const SESSION_LIMITS = {
  staff: { idleDays: 7, absoluteDays: 30, sliding: false },
  patient: { idleDays: 180, absoluteDays: 180, sliding: true },
} as const

const DAY_MS = 86_400_000
/** The previous refresh token is still accepted this long after a rotation: a retry after a lost response. */
const RETRY_GRACE_MS = 60_000
/** last_used_at is written at most this often (SQLite has one writer). */
const TOUCH_EVERY_MS = 5 * 60_000

/** Starts a session for this install, replacing any session it already had. Returns the raw refresh token once. */
export function startAppSession(subject: AppSubject, app: AppName, device: AppDevice): { session: AppSession; refreshToken: string } {
  const refreshToken = randomToken()
  const now = Date.now()
  const session = db.transaction(
    (tx) => {
      tx.update(app_sessions)
        .set({ revoked_at: iso(now), revoked_reason: 'replaced' })
        .where(and(eq(app_sessions.app, app), eq(app_sessions.install_id, device.installId), isNull(app_sessions.revoked_at)))
        .run()
      return tx
        .insert(app_sessions)
        .values({
          subject_type: subject.type,
          user_id: subject.type === 'staff' ? subject.userId : null,
          patient_id: subject.type === 'patient' ? subject.patientId : null,
          aal: subject.type === 'staff' ? subject.aal : 'aal1',
          refresh_hash: sha256(refreshToken),
          refreshed_at: iso(now),
          app,
          install_id: device.installId,
          device_name: device.name ?? null,
          platform: device.platform,
          app_version: device.appVersion ?? null,
          created_at: iso(now),
          last_used_at: iso(now),
          expires_at: iso(now + SESSION_LIMITS[subject.type].absoluteDays * DAY_MS),
        })
        .returning()
        .get()
    },
    { behavior: 'immediate' },
  )
  return { session, refreshToken }
}

export function getAppSession(id: string): AppSession | undefined {
  return db.select().from(app_sessions).where(eq(app_sessions.id, id)).get()
}

/** When the refresh token stops working unless used: the idle limit or the absolute one, whichever is first. */
export function refreshExpiresAt(s: Pick<AppSession, 'subject_type' | 'expires_at' | 'refreshed_at'>): string {
  const idle = Date.parse(s.refreshed_at) + SESSION_LIMITS[s.subject_type].idleDays * DAY_MS
  return iso(Math.min(idle, Date.parse(s.expires_at)))
}

/** Why a session can no longer be used, or null while it is live. */
export function sessionEndReason(s: AppSession, now = Date.now()): 'revoked' | 'expired' | null {
  if (s.revoked_at) return 'revoked'
  return Date.parse(refreshExpiresAt(s)) <= now ? 'expired' : null
}

/**
 * The staff member behind a staff session, or null when the login was deactivated or its password
 * changed after the session started (the same rules as the admin panel's cookie).
 */
export function staffForSession(s: AppSession): LoadedStaff | null {
  if (s.subject_type !== 'staff' || !s.user_id) return null
  return loadStaff(s.user_id, { aal: s.aal, issuedAt: Math.floor(Date.parse(s.created_at) / 1000) })
}

export type RefreshResult =
  | { ok: true; session: AppSession; refreshToken: string }
  | { ok: false; code: 'invalid_refresh' | 'refresh_reused' | 'session_expired' | 'session_revoked' }

/** Swaps a refresh token for a new one (rotation). */
export function refreshAppSession(refreshToken: string, appVersion?: string | null): RefreshResult {
  const hash = sha256(refreshToken)
  const now = Date.now()
  return db.transaction(
    (tx): RefreshResult => {
      const revoke = (id: string, reason: string) =>
        tx.update(app_sessions).set({ revoked_at: iso(now), revoked_reason: reason }).where(eq(app_sessions.id, id)).run()

      let session = tx.select().from(app_sessions).where(eq(app_sessions.refresh_hash, hash)).get()
      let retry = false
      if (!session) {
        session = tx.select().from(app_sessions).where(eq(app_sessions.prev_refresh_hash, hash)).get()
        if (!session) return { ok: false, code: 'invalid_refresh' }
        if (session.revoked_at) return { ok: false, code: 'session_revoked' }
        if (now - Date.parse(session.refreshed_at) > RETRY_GRACE_MS) {
          revoke(session.id, 'refresh_reused')
          return { ok: false, code: 'refresh_reused' }
        }
        retry = true
      }

      const ended = sessionEndReason(session, now)
      if (ended === 'revoked') return { ok: false, code: 'session_revoked' }
      if (ended === 'expired') {
        revoke(session.id, 'expired')
        return { ok: false, code: 'session_expired' }
      }
      if (session.subject_type === 'staff' && !staffForSession(session)) {
        revoke(session.id, 'staff_inactive')
        return { ok: false, code: 'session_revoked' }
      }

      const next = randomToken()
      const limits = SESSION_LIMITS[session.subject_type]
      const updated = tx
        .update(app_sessions)
        .set({
          refresh_hash: sha256(next),
          // A retry keeps the original previous token and rotation time, so the window doesn't stretch.
          ...(retry ? {} : { prev_refresh_hash: hash, refreshed_at: iso(now) }),
          last_used_at: iso(now),
          ...(appVersion ? { app_version: appVersion } : {}),
          ...(limits.sliding ? { expires_at: iso(now + limits.absoluteDays * DAY_MS) } : {}),
        })
        .where(eq(app_sessions.id, session.id))
        .returning()
        .get()
      return { ok: true, session: updated, refreshToken: next }
    },
    { behavior: 'immediate' },
  )
}

/** Records use of a session (throttled) and the app version it reported. */
export function touchAppSession(s: AppSession, appVersion?: string | null): void {
  const now = Date.now()
  const versionChanged = Boolean(appVersion && appVersion !== s.app_version)
  if (!versionChanged && now - Date.parse(s.last_used_at) < TOUCH_EVERY_MS) return
  db.update(app_sessions)
    .set({ last_used_at: iso(now), ...(versionChanged ? { app_version: appVersion } : {}) })
    .where(eq(app_sessions.id, s.id))
    .run()
}

/** Ends one session. Returns false when it was already ended. */
export function revokeAppSession(id: string, reason: string): boolean {
  const res = db
    .update(app_sessions)
    .set({ revoked_at: iso(), revoked_reason: reason })
    .where(and(eq(app_sessions.id, id), isNull(app_sessions.revoked_at)))
    .run()
  return res.changes > 0
}

/** Signs out the install holding this refresh token (or its previous one). Unknown tokens are ignored. */
export function revokeByRefreshToken(refreshToken: string, reason = 'logout'): void {
  const hash = sha256(refreshToken)
  const session =
    db.select({ id: app_sessions.id }).from(app_sessions).where(eq(app_sessions.refresh_hash, hash)).get() ??
    db.select({ id: app_sessions.id }).from(app_sessions).where(eq(app_sessions.prev_refresh_hash, hash)).get()
  if (session) revokeAppSession(session.id, reason)
}

/** Ends every app session of a staff member (deactivation, password change). */
export function revokeStaffAppSessions(userId: string, reason: string): number {
  return db
    .update(app_sessions)
    .set({ revoked_at: iso(), revoked_reason: reason })
    .where(and(eq(app_sessions.user_id, userId), isNull(app_sessions.revoked_at)))
    .run().changes
}

export type StaffDevice = {
  id: string
  user_id: string
  staff_name: string
  device_name: string | null
  platform: AppPlatform
  app_version: string | null
  created_at: string
  last_used_at: string
}

/** Live admin-app sessions, newest use first: one staff member's, or everyone's (for the owner). */
export function listStaffDevices(userId?: string): StaffDevice[] {
  const rows = db
    .select({
      id: app_sessions.id,
      user_id: app_sessions.user_id,
      staff_name: staff.full_name,
      device_name: app_sessions.device_name,
      platform: app_sessions.platform,
      app_version: app_sessions.app_version,
      created_at: app_sessions.created_at,
      last_used_at: app_sessions.last_used_at,
      // For the idle and absolute expiry checks.
      expires_at: app_sessions.expires_at,
      refreshed_at: app_sessions.refreshed_at,
    })
    .from(app_sessions)
    .innerJoin(staff, eq(staff.user_id, app_sessions.user_id))
    .where(and(eq(app_sessions.subject_type, 'staff'), isNull(app_sessions.revoked_at), userId ? eq(app_sessions.user_id, userId) : undefined))
    .orderBy(desc(app_sessions.last_used_at))
    .all()
  const now = Date.now()
  return rows
    .filter((r) => Date.parse(refreshExpiresAt({ subject_type: 'staff', ...r })) > now)
    .map((r) => ({
      id: r.id,
      user_id: r.user_id!,
      staff_name: r.staff_name,
      device_name: r.device_name,
      platform: r.platform,
      app_version: r.app_version,
      created_at: r.created_at,
      last_used_at: r.last_used_at,
    }))
}

/**
 * Saves this install's push token (undefined keeps it), on/off switch and per-kind preferences
 * (merged). A token moves with the phone, so it is cleared from any other session.
 */
export function setPushToken(sessionId: string, token: string | null | undefined, enabled?: boolean, prefs?: Record<string, boolean>): AppSession {
  return db.transaction(
    (tx) => {
      if (token) tx.update(app_sessions).set({ push_token: null }).where(and(eq(app_sessions.push_token, token), ne(app_sessions.id, sessionId))).run()
      const current = prefs ? (tx.select({ push_prefs: app_sessions.push_prefs }).from(app_sessions).where(eq(app_sessions.id, sessionId)).get()?.push_prefs ?? {}) : null
      return tx
        .update(app_sessions)
        .set({
          ...(token === undefined ? {} : { push_token: token }),
          ...(enabled === undefined ? {} : { push_enabled: enabled }),
          ...(current ? { push_prefs: { ...current, ...prefs } } : {}),
        })
        .where(eq(app_sessions.id, sessionId))
        .returning()
        .get()
    },
    { behavior: 'immediate' },
  )
}
