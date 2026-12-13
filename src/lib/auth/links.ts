import 'server-only'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db, auth_tokens } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso, isoIn } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import { randomToken, sha256 } from '@/lib/security/tokens'
import { env } from '@/lib/env'
import { notifyEmail } from '@/lib/notify'
import { emailLayout } from '@/lib/notify/email'

/**
 * Single-use links for staff: invitations (72 hours) and password resets (1 hour). Only a hash of
 * the token is stored. Creating a new link of the same kind voids the earlier ones.
 */
export type LinkPurpose = 'invite' | 'reset'
const TTL_MINUTES: Record<LinkPurpose, number> = { invite: 72 * 60, reset: 60 }

export async function createAuthLink(userId: string, purpose: LinkPurpose): Promise<string> {
  const token = randomToken()
  await withTx(db, async (tx) => {
    await tx
      .update(auth_tokens)
      .set({ used_at: iso() })
      .where(and(eq(auth_tokens.user_id, userId), eq(auth_tokens.purpose, purpose), isNull(auth_tokens.used_at)))
    await tx.insert(auth_tokens).values({ user_id: userId, purpose, token_hash: sha256(token), expires_at: isoIn(TTL_MINUTES[purpose]) })
  })
  return `${env.siteUrl}/admin/set-password?token=${token}`
}

/** The user a still-valid link belongs to, without using it up. */
export async function peekAuthLink(token: string): Promise<{ userId: string; purpose: LinkPurpose } | null> {
  if (!token) return null
  const [row] = await db
    .select()
    .from(auth_tokens)
    .where(and(eq(auth_tokens.token_hash, sha256(token)), isNull(auth_tokens.used_at), gt(auth_tokens.expires_at, iso())))
  return row ? { userId: row.user_id, purpose: row.purpose } : null
}

/**
 * Marks a link used. Returns its user, or null when the link is unknown, used or expired. The
 * update is conditional (still unused, not expired), so of two concurrent uses only one wins.
 */
export async function consumeAuthLink(token: string): Promise<{ userId: string; purpose: LinkPurpose } | null> {
  const found = await peekAuthLink(token)
  if (!found) return null
  const now = iso()
  const changes = affectedRows(
    await db
      .update(auth_tokens)
      .set({ used_at: now })
      .where(and(eq(auth_tokens.token_hash, sha256(token)), isNull(auth_tokens.used_at), gt(auth_tokens.expires_at, now))),
  )
  return changes === 1 ? found : null
}

/**
 * Email an invitation or reset link. In development the link is also printed to the console, since
 * email is usually not set up there. Returns the link so the owner can share it another way.
 */
export async function sendPasswordLink(userId: string, email: string, purpose: 'invite' | 'reset', inviter?: string): Promise<string> {
  const link = await createAuthLink(userId, purpose)
  const invite = purpose === 'invite'
  const { html, text } = emailLayout({
    preheader: invite ? 'You have been invited to the KeshDerma admin panel.' : 'Reset your KeshDerma admin password.',
    heading: invite ? 'Your KeshDerma admin account' : 'Reset your password',
    intro: invite
      ? `${inviter ?? 'The clinic owner'} has invited you to the KeshDerma Clinic admin panel. Choose a password to finish setting up your account. The link works for 72 hours.`
      : 'Someone asked to reset the password for this admin account. If it was you, choose a new password below. The link works for one hour. If it wasn’t you, ignore this email.',
    cta: { label: invite ? 'Choose a password' : 'Reset password', url: link },
    footer: 'KeshDerma Clinic admin',
    siteUrl: env.siteUrl,
  })
  const subject = invite ? 'Your KeshDerma admin account' : 'Reset your KeshDerma admin password'
  await notifyEmail(email, invite ? 'staff_invite' : 'password_reset', { subject, html, text })
  if (process.env.NODE_ENV !== 'production') console.info(`[auth:dev] ${purpose} link for ${email}: ${link}`)
  return link
}
