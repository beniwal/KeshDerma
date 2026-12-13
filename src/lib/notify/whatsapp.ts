import 'server-only'
import { getWhatsAppConfig, whatsappTemplateLang, type WhatsAppConfig } from '@/lib/integration-settings'
import { waNumber } from '@/lib/phone'

/**
 * Approved WhatsApp message templates (Meta "utility" category). Their exact texts are in
 * docs/whatsapp-templates.md for submission in WhatsApp Manager. Body variables are positional.
 */
export type WhatsAppTemplateName =
  | 'booking_confirmed' // {{1}} name, {{2}} service, {{3}} date & time, {{4}} ref; URL button: manage link
  | 'booking_received' // {{1}} name, {{2}} service, {{3}} date & time, {{4}} ref (pay later / pending); URL button: manage link
  | 'reminder_24h' // {{1}} name, {{2}} date & time, {{3}} clinic address; URL button: manage link
  | 'reminder_2h' // {{1}} name, {{2}} time; URL button: manage link
  | 'rescheduled' // {{1}} name, {{2}} new date & time, {{3}} ref; URL button: manage link
  | 'cancelled' // {{1}} name, {{2}} date & time, {{3}} refund note
  | 'payment_link' // {{1}} name, {{2}} amount, {{3}} purpose; URL button: payment link id
  | 'payment_received' // {{1}} name, {{2}} amount, {{3}} receipt number
  | 'feedback_request' // {{1}} name; URL button: feedback link
  | 'staff_alert' // {{1}} alert text (sent to reception)

const API_VERSION = process.env.WHATSAPP_API_VERSION ?? 'v23.0'

export async function sendWhatsAppTemplate(
  to: string,
  template: WhatsAppTemplateName,
  params: string[],
  opts: { buttonUrlSuffix?: string; language?: string } = {},
  /** The saved settings by default; the admin test passes the form's values. */
  config?: WhatsAppConfig,
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  config ??= await getWhatsAppConfig()
  const components: unknown[] = []
  if (params.length) {
    components.push({
      type: 'body',
      // WhatsApp rejects newlines and tabs in template variables, and limits length.
      parameters: params.map((text) => ({ type: 'text', text: text.replace(/[\n\t]+/g, ' ').slice(0, 1000) })),
    })
  }
  if (opts.buttonUrlSuffix) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: opts.buttonUrlSuffix }],
    })
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: waNumber(to),
        type: 'template',
        template: { name: template, language: { code: opts.language ?? (await whatsappTemplateLang(config)) }, components },
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const json = (await res.json()) as { messages?: { id: string }[]; error?: { message?: string } }
    if (!res.ok) return { ok: false, error: json.error?.message ?? `HTTP ${res.status}` }
    return { ok: true, messageId: json.messages?.[0]?.id }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
