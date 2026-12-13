import { and, eq, inArray } from 'drizzle-orm'
import { getWhatsAppConfig } from '@/lib/integration-settings'
import { hmacHex, safeEqual, sha256 } from '@/lib/security/tokens'
import { db, notification_log } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import type { Enums } from '@/lib/db/types'

/**
 * Meta WhatsApp Cloud API webhook. Configure in Meta → WhatsApp → Configuration:
 *   Callback URL {SITE_URL}/api/whatsapp/webhook, verify token and app secret from
 *   Admin → Settings → Integrations → WhatsApp, subscribe to the "messages" field. Delivery statuses update notification_log.
 */

/** Subscription handshake: echo hub.challenge when the verify token matches. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token') ?? ''
  const challenge = url.searchParams.get('hub.challenge') ?? ''
  const expected = (await getWhatsAppConfig()).verifyToken
  if (mode === 'subscribe' && expected && safeEqual(sha256(token), sha256(expected))) {
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } })
  }
  return new Response('Forbidden', { status: 403 })
}

type StatusEvent = {
  id?: string
  status?: string
  timestamp?: string
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[]
}

type WebhookBody = {
  object?: string
  entry?: { changes?: { field?: string; value?: { statuses?: StatusEvent[] } }[] }[]
}

type Status = Enums['notification_status']

// Never move a message backwards (webhooks can arrive out of order): only update from these states.
const UPGRADE_FROM: Record<string, Status[]> = {
  sent: ['queued'],
  delivered: ['queued', 'sent'],
  read: ['queued', 'sent', 'delivered'],
  failed: ['queued', 'sent', 'delivered', 'skipped'],
}

export async function POST(request: Request) {
  const secret = (await getWhatsAppConfig()).appSecret
  if (!secret) return new Response('Not configured', { status: 503 })
  const raw = await request.text()
  const header = request.headers.get('x-hub-signature-256') ?? ''
  const expected = `sha256=${hmacHex(secret, raw)}`
  if (!safeEqual(sha256(header), sha256(expected))) return new Response('Invalid signature', { status: 401 })

  let body: WebhookBody
  try {
    body = JSON.parse(raw) as WebhookBody
  } catch {
    return new Response('Bad request', { status: 400 })
  }

  let updated = 0
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) {
        const status = s.status ?? ''
        if (!s.id || !(status in UPGRADE_FROM)) continue
        const err = s.errors?.[0]
        const error = status === 'failed' && err ? [err.code, err.title ?? err.message, err.error_data?.details].filter(Boolean).join(' · ').slice(0, 500) : null
        updated += affectedRows(
          await db
            .update(notification_log)
            .set({ status: status as Status, ...(error ? { error } : {}) })
            .where(and(eq(notification_log.provider_message_id, s.id), inArray(notification_log.status, UPGRADE_FROM[status]))),
        )
      }
    }
  }
  // Always 200 quickly so Meta does not retry valid deliveries.
  return Response.json({ ok: true, updated })
}
