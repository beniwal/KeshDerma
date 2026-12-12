import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { db, app_sessions, staff, type APP_NAMES, type APP_PLATFORMS } from '@/lib/db'
import type { Conn } from '@/lib/db/connection'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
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
/** last_used_at is written at most this often (a write on every request would be wasted work). */
const TOUCH_EVERY_MS = 5 * 60_000

/**
 * Starts a session for this install, replacing any session it already had. Returns the raw refresh token once.
 * A session belongs to exactly one subject (staff: user_id only; patient: patient_id only). The
 * database can't CHECK that (the columns' foreign keys cascade), so it is enforced here.
 */
export async function startAppSession(subject: AppSubject, app: AppName, device: AppDevice): Promise<{ session: AppSession; refreshToken: string }> {
  const userId = subject.type === 'staff' ? subject.userId : null
  const patientId = subject.type === 'patient' ? subject.patientId : null
  const valid = subject.type === 'staff' ? Boolean(userId) && patientId === null : subject.type === 'patient' ? Boolean(patientId) && userId === null : false
  if (!valid) {
    throw new Error(`startAppSession: invalid subject ${JSON.stringify((subject as { type?: unknown }).type)}`)
  }
  const refreshToken = randomToken()
  const now = Date.now()
  const id = randomUUID()
  const session = await withTx(db, async (tx) => {
    // The unique index app_sessions_install_live allows one live session per (app, install).
    await tx
      .update(app_sessions)
      .set({ revoked_at: iso(now), revoked_reason: 'replaced' })
      .where(and(eq(app_sessions.app, app), eq(app_sessions.install_id, device.installId), isNull(app_sessions.revoked_at)))
    await tx.insert(app_sessions).values({
      id,
      subject_type: subject.type,
      user_id: userId,
      patient_id: patientId,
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
    const [row] = await tx.select().from(app_sessions).where(eq(app_sessions.id, id))
    return row
  })
  return { session, refreshToken }
}

export async function getAppSession(id: string, conn: Conn = db): Promise<AppSession | undefined> {
  const [row] = await conn.select().from(app_sessions).where(eq(app_sessions.id, id))
  return row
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
 * changed after the session started (the same rules as the admin panel's cookie). Pass `conn`
 * when called inside a transaction.
 */
export async function staffForSession(s: AppSession, conn: Conn = db): Promise<LoadedStaff | null> {
  if (s.subject_type !== 'staff' || !s.user_id) return null
  return loadStaff(s.user_id, { aal: s.aal, issuedAt: Math.floor(Date.parse(s.created_at) / 1000) }, conn)
}

export type RefreshResult =
  | { ok: true; session: AppSession; refreshToken: string }
  | { ok: false; code: 'invalid_refresh' | 'refresh_reused' | 'session_expired' | 'session_revoked' }

/**
 * Swaps a refresh token for a new one (rotation). The session row is locked (SELECT … FOR UPDATE)
 * before anything is decided, so concurrent refreshes with the same token run one after the other:
 * the second sees the token as the previous one, exactly as a sequential retry would.
 */
export async function refreshAppSession(refreshToken: string, appVersion?: string | null): Promise<RefreshResult> {
  const hash = sha256(refreshToken)
  const now = Date.now()
  return withTx(db, async (tx): Promise<RefreshResult> => {
    const revoke = async (id: string, reason: string) => {
      await tx.update(app_sessions).set({ revoked_at: iso(now), revoked_reason: reason }).where(eq(app_sessions.id, id))
    }

    let [session] = await tx.select().from(app_sessions).where(eq(app_sessions.refresh_hash, hash)).for('update')
    let retry = false
    if (!session) {
      ;[session] = await tx.select().from(app_sessions).where(eq(app_sessions.prev_refresh_hash, hash)).limit(1).for('update')
      if (!session) return { ok: false, code: 'invalid_refresh' }
      if (session.revoked_at) return { ok: false, code: 'session_revoked' }
      if (now - Date.parse(session.refreshed_at) > RETRY_GRACE_MS) {
        await revoke(session.id, 'refresh_reused')
        return { ok: false, code: 'refresh_reused' }
      }
      retry = true
    }

    const ended = sessionEndReason(session, now)
    if (ended === 'revoked') return { ok: false, code: 'session_revoked' }
    if (ended === 'expired') {
      await revoke(session.id, 'expired')
      return { ok: false, code: 'session_expired' }
    }
    if (session.subject_type === 'staff' && !(await staffForSession(session, tx))) {
      await revoke(session.id, 'staff_inactive')
      return { ok: false, code: 'session_revoked' }
    }

    const next = randomToken()
    const limits = SESSION_LIMITS[session.subject_type]
    await tx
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
    const [updated] = await tx.select().from(app_sessions).where(eq(app_sessions.id, session.id))
    return { ok: true, session: updated, refreshToken: next }
  })
}

/** Records use of a session (throttled) and the app version it reported. */
export async function touchAppSession(s: AppSession, appVersion?: string | null): Promise<void> {
  const now = Date.now()
  const versionChanged = Boolean(appVersion && appVersion !== s.app_version)
  if (!versionChanged && now - Date.parse(s.last_used_at) < TOUCH_EVERY_MS) return
  await db
    .update(app_sessions)
    .set({ last_used_at: iso(now), ...(versionChanged ? { app_version: appVersion } : {}) })
    .where(eq(app_sessions.id, s.id))
}

/** Ends one session. Returns false when it was already ended. */
export async function revokeAppSession(id: string, reason: string, conn: Conn = db): Promise<boolean> {
  const n = affectedRows(
    await conn
      .update(app_sessions)
      .set({ revoked_at: iso(), revoked_reason: reason })
      .where(and(eq(app_sessions.id, id), isNull(app_sessions.revoked_at))),
  )
  return n > 0
}

/** Signs out the install holding this refresh token (or its previous one). Unknown tokens are ignored. */
export async function revokeByRefreshToken(refreshToken: string, reason = 'logout'): Promise<void> {
  const hash = sha256(refreshToken)
  const [current] = await db.select({ id: app_sessions.id }).from(app_sessions).where(eq(app_sessions.refresh_hash, hash))
  const [session] = current
    ? [current]
    : await db.select({ id: app_sessions.id }).from(app_sessions).where(eq(app_sessions.prev_refresh_hash, hash)).limit(1)
  if (session) await revokeAppSession(session.id, reason)
}

/** Ends every app session of a staff member (deactivation, password change). */
export async function revokeStaffAppSessions(userId: string, reason: string, conn: Conn = db): Promise<number> {
  return affectedRows(
    await conn
      .update(app_sessions)
      .set({ revoked_at: iso(), revoked_reason: reason })
      .where(and(eq(app_sessions.user_id, userId), isNull(app_sessions.revoked_at))),
  )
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
export async function listStaffDevices(userId?: string): Promise<StaffDevice[]> {
  const rows = await db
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
export async function setPushToken(
  sessionId: string,
  token: string | null | undefined,
  enabled?: boolean,
  prefs?: Record<string, boolean>,
): Promise<AppSession> {
  return withTx(db, async (tx) => {
    if (token) await tx.update(app_sessions).set({ push_token: null }).where(and(eq(app_sessions.push_token, token), ne(app_sessions.id, sessionId)))
    // Locked: the preferences are merged (read, then written), so concurrent saves must not lose each other's keys.
    const current = prefs
      ? ((await tx.select({ push_prefs: app_sessions.push_prefs }).from(app_sessions).where(eq(app_sessions.id, sessionId)).for('update'))[0]?.push_prefs ?? {})
      : null
    await tx
      .update(app_sessions)
      .set({
        ...(token === undefined ? {} : { push_token: token }),
        ...(enabled === undefined ? {} : { push_enabled: enabled }),
        ...(current ? { push_prefs: { ...current, ...prefs } } : {}),
      })
      .where(eq(app_sessions.id, sessionId))
    const [row] = await tx.select().from(app_sessions).where(eq(app_sessions.id, sessionId))
    return row
  })
}
