import 'server-only'
import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { db, notification_log } from '@/lib/db'
import { errorMessage } from '@/lib/db/errors'
import { whatsappConfigured } from '@/lib/integration-settings'
import { emailConfigured } from '@/lib/email-settings'
import type { Json } from '@/lib/db/types'
import { sendWhatsAppTemplate, type WhatsAppTemplateName } from './whatsapp'
import { sendEmail, type EmailAttachment } from './email'

export type { WhatsAppTemplateName } from './whatsapp'

type Links = { appointmentId?: string | null; paymentId?: string | null }

type LogRow = {
  channel: 'whatsapp' | 'email' | 'sms'
  template: string
  recipient: string
  payload: { [key: string]: Json | undefined }
} & Links

export async function logStart(row: LogRow): Promise<string | null> {
  try {
    const id = randomUUID()
    await db
      .insert(notification_log)
      .values({
        id,
        channel: row.channel,
        template: row.template,
        recipient: row.recipient,
        appointment_id: row.appointmentId ?? null,
        payment_id: row.paymentId ?? null,
        payload: row.payload ?? {},
        status: 'queued',
      })
    return id
  } catch (err) {
    // Logging must never stop the message itself from being sent.
    console.error('[notify] log insert failed', errorMessage(err))
    return null
  }
}

export async function logFinish(
  id: string | null,
  status: 'sent' | 'failed' | 'skipped',
  extra: { providerId?: string; error?: string } = {},
) {
  if (!id) return
  try {
    await db
      .update(notification_log)
      .set({
        status,
        provider_message_id: extra.providerId ?? null,
        error: extra.error ?? null,
        attempts: sql`${notification_log.attempts} + 1`,
      })
      .where(eq(notification_log.id, id))
  } catch (err) {
    console.error('[notify] log update failed', errorMessage(err))
  }
}

/**
 * Send an approved WhatsApp template and record it in notification_log.
 * `params` are the template's body variables in order ({{1}}, {{2}}, …).
 * In development without WhatsApp keys the message is logged and marked "skipped".
 */
export async function notifyWhatsApp(
  to: string,
  template: WhatsAppTemplateName,
  params: string[],
  links: Links = {},
  opts: { buttonUrlSuffix?: string; language?: string } = {},
): Promise<{ ok: boolean; logId: string | null }> {
  const logId = await logStart({ channel: 'whatsapp', template, recipient: to, payload: { params, ...opts }, ...links })
  if (!(await whatsappConfigured())) {
    console.info(`[notify:whatsapp:dev] → ${to} ${template}`, params)
    await logFinish(logId, 'skipped', { error: 'WhatsApp not configured (development)' })
    return { ok: true, logId }
  }
  const result = await sendWhatsAppTemplate(to, template, params, opts)
  await logFinish(logId, result.ok ? 'sent' : 'failed', { providerId: result.messageId, error: result.error })
  return { ok: result.ok, logId }
}

/** Send an email and record it in notification_log. Logged and "skipped" without a Resend key. */
export async function notifyEmail(
  to: string,
  template: string,
  message: { subject: string; html: string; text: string; attachments?: EmailAttachment[] },
  links: Links = {},
): Promise<{ ok: boolean; logId: string | null }> {
  const logId = await logStart({
    channel: 'email',
    template,
    recipient: to,
    payload: { subject: message.subject, attachments: (message.attachments ?? []).map((a) => a.filename) },
    ...links,
  })
  if (!(await emailConfigured())) {
    console.info(`[notify:email:dev] → ${to} "${message.subject}"`)
    await logFinish(logId, 'skipped', { error: 'Email not configured (development)' })
    return { ok: true, logId }
  }
  const result = await sendEmail(to, message)
  await logFinish(logId, result.ok ? 'sent' : 'failed', { providerId: result.id, error: result.error })
  return { ok: result.ok, logId }
}

/** Re-send a logged notification (admin "retry"). Only WhatsApp templates carry enough data to replay. */
export async function retryNotification(logId: string): Promise<boolean> {
  const [row] = await db.select().from(notification_log).where(eq(notification_log.id, logId))
  if (!row || row.channel !== 'whatsapp') return false
  const payload = (row.payload ?? {}) as { params?: string[]; buttonUrlSuffix?: string; language?: string }
  if (!(await whatsappConfigured())) {
    await logFinish(logId, 'skipped', { error: 'WhatsApp not configured (development)' })
    return true
  }
  const result = await sendWhatsAppTemplate(row.recipient, row.template as WhatsAppTemplateName, payload.params ?? [], {
    buttonUrlSuffix: payload.buttonUrlSuffix,
    language: payload.language,
  })
  await logFinish(logId, result.ok ? 'sent' : 'failed', { providerId: result.messageId, error: result.error })
  return result.ok
}
