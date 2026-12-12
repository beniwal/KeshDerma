import 'server-only'
import nodemailer, { type Transporter } from 'nodemailer'
import { getEmailConfig, type EmailConfig } from '@/lib/email-settings'

export type EmailAttachment = { filename: string; content: Buffer | string; contentType?: string }

// Reused while the settings stay the same; a change in Admin → Settings → Email makes a new one.
let cached: { key: string; transporter: Transporter } | undefined

function transport(c: EmailConfig): Transporter {
  const key = JSON.stringify([c.host, c.port, c.secure, c.user, c.password])
  if (cached?.key !== key) {
    cached?.transporter.close()
    cached = { key, transporter: createTransport(c) }
  }
  return cached.transporter
}

function createTransport(c: EmailConfig): Transporter {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: c.user ? { user: c.user, pass: c.password } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })
}

type Message = { subject: string; html: string; text: string; attachments?: EmailAttachment[] }

async function send(t: Transporter, from: string, to: string, message: Message) {
  const info = await t.sendMail({
    from,
    to,
    subject: message.subject,
    html: message.html,
    text: message.text,
    attachments: message.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
  })
  return info.messageId as string
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Send with the email settings in use (Admin → Settings → Email, or else SMTP_* variables). */
export async function sendEmail(to: string, message: Message): Promise<{ ok: boolean; id?: string; error?: string }> {
  const c = await getEmailConfig()
  try {
    return { ok: true, id: await send(transport(c), c.from, to, message) }
  } catch (err) {
    return { ok: false, error: errorText(err) }
  }
}

/** Log in and send one message with the given settings, without caching them (admin "Send test email"). */
export async function sendTestEmail(c: EmailConfig, to: string, message: Message): Promise<{ ok: boolean; id?: string; error?: string }> {
  const t = createTransport(c)
  try {
    await t.verify()
    return { ok: true, id: await send(t, c.from, to, message) }
  } catch (err) {
    return { ok: false, error: errorText(err) }
  } finally {
    t.close()
  }
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Branded, table-based HTML email shell (renders in Gmail and Outlook).
 * `rows` are [label, value] pairs; values are escaped.
 */
export function emailLayout(opts: {
  preheader: string
  heading: string
  intro: string
  rows?: [string, string][]
  cta?: { label: string; url: string }
  footer: string
  siteUrl: string
}): { html: string; text: string } {
  const rows = (opts.rows ?? [])
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#5b5f58;font-size:14px;width:40%">${esc(k)}</td><td style="padding:6px 0;color:#151815;font-size:14px;font-weight:600">${esc(v)}</td></tr>`,
    )
    .join('')
  const cta = opts.cta
    ? `<tr><td style="padding:24px 0 8px"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:#1e6232;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:600;font-size:15px">${esc(opts.cta.label)}</a></td></tr>`
    : ''
  const html = `<!doctype html><html><body style="margin:0;background:#fbf8f1;font-family:Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf8f1;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e0d2;border-radius:18px;padding:32px">
<tr><td style="padding-bottom:20px"><img src="${esc(opts.siteUrl)}/brand/emblem-128.png" width="48" height="48" alt="KeshDerma Clinic" style="vertical-align:middle"> <span style="font-family:Georgia,serif;font-size:22px;color:#0b3d1b;vertical-align:middle">Kesh</span><span style="font-family:Georgia,serif;font-size:22px;color:#a87818;vertical-align:middle">Derma</span></td></tr>
<tr><td style="font-family:Georgia,serif;font-size:26px;color:#0b3d1b;padding-bottom:12px">${esc(opts.heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#151815;padding-bottom:12px">${esc(opts.intro)}</td></tr>
${rows ? `<tr><td><table role="presentation" width="100%" style="border-top:1px solid #e6e0d2;border-bottom:1px solid #e6e0d2;margin:8px 0">${rows}</table></td></tr>` : ''}
${cta}
<tr><td style="font-size:12px;line-height:1.6;color:#8a8d86;padding-top:24px">${esc(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`
  const text = [
    opts.heading,
    '',
    opts.intro,
    '',
    ...(opts.rows ?? []).map(([k, v]) => `${k}: ${v}`),
    ...(opts.cta ? ['', `${opts.cta.label}: ${opts.cta.url}`] : []),
    '',
    opts.footer,
  ].join('\n')
  return { html, text }
}
