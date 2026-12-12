import 'server-only'
import { and, count, desc, eq, gte } from 'drizzle-orm'
import { db, notification_log, NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { iso } from '@/lib/db/time'
import { audit } from '@/lib/audit'
import type { StaffUser } from '@/lib/auth/staff-core'
import { retryNotification } from './index'

/**
 * The messages log (every WhatsApp, email and push sent), for staff with the "notifications"
 * permission (the caller checks it). Shared by the admin panel and the admin app.
 */
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number]
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number]
export type NotificationFilters = { channel: NotificationChannel | null; status: NotificationStatus | null; template: string | null; q: string }

export function parseNotificationFilters(input: Record<string, unknown>): NotificationFilters {
  const one = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    channel: (NOTIFICATION_CHANNELS as readonly string[]).includes(one(input.channel)) ? (one(input.channel) as NotificationChannel) : null,
    status: (NOTIFICATION_STATUSES as readonly string[]).includes(one(input.status)) ? (one(input.status) as NotificationStatus) : null,
    template: /^[a-z0-9_]{2,40}$/.test(one(input.template)) ? one(input.template) : null,
    q: one(input.q).trim().slice(0, 60),
  }
}

export async function listNotifications(f: NotificationFilters, page: number, pageSize: number) {
  const t = notification_log
  const where = and(
    f.channel ? eq(t.channel, f.channel) : undefined,
    f.status ? eq(t.status, f.status) : undefined,
    f.template ? eq(t.template, f.template) : undefined,
    f.q ? contains(t.recipient, f.q) : undefined,
  )
  const rows = await db
    .select({
      id: t.id,
      channel: t.channel,
      template: t.template,
      recipient: t.recipient,
      status: t.status,
      error: t.error,
      attempts: t.attempts,
      payload: t.payload,
      appointment_id: t.appointment_id,
      payment_id: t.payment_id,
      created_at: t.created_at,
      updated_at: t.updated_at,
    })
    .from(t)
    .where(where)
    .orderBy(desc(t.created_at))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
  const [totalRow] = await db.select({ n: count() }).from(t).where(where)
  const [failedRow] = await db
    .select({ n: count() })
    .from(t)
    .where(and(eq(t.status, 'failed'), gte(t.created_at, iso(Date.now() - 7 * 86_400_000))))
  return { rows, count: totalRow?.n ?? 0, failedThisWeek: failedRow?.n ?? 0 }
}
export type NotificationRow = Awaited<ReturnType<typeof listNotifications>>['rows'][number]

/** Bearer values in stored payloads (manage-link tokens) are masked before showing them. */
export function maskPayload(payload: unknown): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(payload ?? {})) as Record<string, unknown>
  if (typeof clone.buttonUrlSuffix === 'string' && clone.buttonUrlSuffix.length > 10) clone.buttonUrlSuffix = `${clone.buttonUrlSuffix.slice(0, 6)}…`
  return clone
}

/** Doctors read the log; the front desk resends. */
export function canRetryNotifications(user: Pick<StaffUser, 'role'>): boolean {
  return user.role !== 'doctor'
}

/** Re-send a failed WhatsApp message with its original template, parameters and button. */
export async function retryAsStaff(user: Pick<StaffUser, 'id' | 'email'>, id: string): Promise<boolean> {
  const ok = await retryNotification(id)
  await audit(user, 'notification.retry', 'notification', id, { after: { ok } })
  return ok
}
