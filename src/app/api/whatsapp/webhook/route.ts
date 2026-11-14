import { env } from '@/lib/env'
import { hmacHex, safeEqual, sha256 } from '@/lib/security/tokens'
import { serviceDb } from '@/lib/supabase/clients'

/**
 * Meta WhatsApp Cloud API webhook. Configure in Meta → WhatsApp → Configuration:
 *   Callback URL {SITE_URL}/api/whatsapp/webhook, verify token = WHATSAPP_VERIFY_TOKEN,
 *   subscribe to the "messages" field. Delivery statuses update notification_log.
 */

/** Subscription handshake: echo hub.challenge when the verify token matches. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token') ?? ''
  const challenge = url.searchParams.get('hub.challenge') ?? ''
  const expected = env.whatsapp.verifyToken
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

// Never move a message backwards (webhooks can arrive out of order): only update from these states.
const UPGRADE_FROM: Record<string, string[]> = {
  sent: ['queued'],
  delivered: ['queued', 'sent'],
  read: ['queued', 'sent', 'delivered'],
  failed: ['queued', 'sent', 'delivered', 'skipped'],
}

export async function POST(request: Request) {
  const secret = env.whatsapp.appSecret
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

  const db = serviceDb()
  let updated = 0
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) {
        const status = s.status ?? ''
        if (!s.id || !(status in UPGRADE_FROM)) continue
        const err = s.errors?.[0]
        const error = status === 'failed' && err ? [err.code, err.title ?? err.message, err.error_data?.details].filter(Boolean).join(' · ').slice(0, 500) : null
        const { data } = await db
          .from('notification_log')
          .update({ status: status as 'sent' | 'delivered' | 'read' | 'failed', ...(error ? { error } : {}) })
          .eq('provider_message_id', s.id)
          .in('status', UPGRADE_FROM[status] as ('queued' | 'sent' | 'delivered' | 'skipped')[])
          .select('id')
        updated += data?.length ?? 0
      }
    }
  }
  // Always 200 quickly so Meta does not retry valid deliveries.
  return Response.json({ ok: true, updated })
}
