import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm'
import { db, app_sessions, notification_log } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { env } from '@/lib/env'

/**
 * Push notifications to the mobile apps through Expo's push service (which relays to Apple and
 * Google). Every message is logged in notification_log as channel "push": "sent" once Expo accepts
 * it, "delivered" or "failed" when the receipt arrives (/api/cron/push-receipts). Lock-screen text
 * must not carry medical details: a name and a time, never a concern.
 */
const SEND_URL = 'https://exp.host/--/api/v2/push/send'
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts'
const BATCH = 100

export type PushMessage = {
  /** The app session the token belongs to (cleared when the phone unregisters). */
  sessionId: string
  token: string
  /** Who it is for, as shown in the messages log (staff email or patient phone). */
  recipient: string
  template: string
  title: string
  body: string
  /** Where tapping it should open, read by the app. */
  data?: Record<string, string>
  appointmentId?: string | null
  paymentId?: string | null
}

type Ticket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } }

function headers(): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(env.expoAccessToken ? { Authorization: `Bearer ${env.expoAccessToken}` } : {}),
  }
}

/** A token Expo no longer accepts belongs to an uninstalled app or a phone with notifications off. */
async function forgetToken(sessionId: string, token: string): Promise<void> {
  await db
    .update(app_sessions)
    .set({ push_token: null })
    .where(and(eq(app_sessions.id, sessionId), eq(app_sessions.push_token, token)))
}

/** Sends the messages (in batches of 100) and logs each one. Never throws. */
export async function sendPush(messages: PushMessage[]): Promise<void> {
  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH)
    // One log row per message, written in one statement; the ids are generated here.
    const logIds = batch.map(() => randomUUID())
    await db.insert(notification_log).values(
      batch.map((m, j) => ({
        id: logIds[j],
        channel: 'push' as const,
        template: m.template,
        recipient: m.recipient,
        appointment_id: m.appointmentId ?? null,
        payment_id: m.paymentId ?? null,
        status: 'queued' as const,
        attempts: 1,
        payload: { title: m.title, body: m.body, data: m.data ?? {}, session_id: m.sessionId },
      })),
    )
    let tickets: Ticket[] = []
    let failure: string | null = null
    try {
      const res = await fetch(SEND_URL, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(batch.map((m) => ({ to: m.token, title: m.title, body: m.body, data: m.data ?? {}, sound: 'default', priority: 'high' }))),
        signal: AbortSignal.timeout(10_000),
      })
      const json = (await res.json().catch(() => ({}))) as { data?: Ticket[]; errors?: { message?: string }[] }
      if (!res.ok || !Array.isArray(json.data)) failure = json.errors?.[0]?.message ?? `Expo answered ${res.status}`
      else tickets = json.data
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err)
    }

    for (const [j, m] of batch.entries()) {
      const ticket = tickets[j]
      const update =
        ticket?.status === 'ok'
          ? { status: 'sent' as const, provider_message_id: ticket.id, error: null }
          : { status: 'failed' as const, error: failure ?? (ticket?.status === 'error' ? (ticket.details?.error ?? ticket.message ?? 'Rejected') : 'No ticket') }
      await db.update(notification_log).set(update).where(eq(notification_log.id, logIds[j]))
      if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') await forgetToken(m.sessionId, m.token)
    }
    if (failure) console.error('[push] send failed', failure)
  }
}

type Receipt = { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } }

/**
 * Reads Expo's receipts for pushes sent between 15 minutes and a day ago, and marks them delivered
 * or failed. Called by /api/cron/push-receipts. Returns how many it updated.
 */
export async function checkPushReceipts(now = Date.now()): Promise<number> {
  const rows = await db
    .select({ id: notification_log.id, ticket: notification_log.provider_message_id, payload: notification_log.payload })
    .from(notification_log)
    .where(
      and(
        eq(notification_log.channel, 'push'),
        eq(notification_log.status, 'sent'),
        isNotNull(notification_log.provider_message_id),
        gte(notification_log.created_at, iso(now - 86_400_000)),
        lte(notification_log.created_at, iso(now - 15 * 60_000)),
      ),
    )
    .limit(1000)
  if (!rows.length) return 0
  const res = await fetch(RECEIPTS_URL, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ ids: rows.map((r) => r.ticket) }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Expo receipts answered ${res.status}`)
  const receipts = ((await res.json()) as { data?: Record<string, Receipt> }).data ?? {}
  let updated = 0
  const delivered: string[] = []
  for (const row of rows) {
    const receipt = receipts[row.ticket!]
    if (!receipt) continue
    if (receipt.status === 'ok') delivered.push(row.id)
    else {
      await db
        .update(notification_log)
        .set({ status: 'failed', error: receipt.details?.error ?? receipt.message ?? 'Not delivered' })
        .where(eq(notification_log.id, row.id))
      const payload = row.payload as { session_id?: string } | null
      if (receipt.details?.error === 'DeviceNotRegistered' && payload?.session_id) {
        await db.update(app_sessions).set({ push_token: null }).where(eq(app_sessions.id, payload.session_id))
      }
    }
    updated++
  }
  if (delivered.length) await db.update(notification_log).set({ status: 'delivered' }).where(inArray(notification_log.id, delivered))
  return updated
}
