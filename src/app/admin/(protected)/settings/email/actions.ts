'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { env } from '@/lib/env'
import {
  configFromInput,
  DEFAULT_FROM_NAME,
  emailConfigured,
  emailDisabled,
  fromAddressFor,
  readStoredEmailSettings,
  redactEmailSettings,
  saveEmailSettings,
  type EmailSettingsInput,
} from '@/lib/email-settings'
import { emailLayout, sendTestEmail } from '@/lib/notify/email'
import { failure, success, str, zodFailure, type ActionState } from '@/lib/admin/action-state'

const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email address.')])

const schema = z
  .object({
    host: z.string().trim().max(200),
    port: z.coerce.number().int('Enter a port number.').min(1, 'Enter a port number.').max(65535, 'Enter a port number.'),
    secure: z.enum(['starttls', 'tls']),
    user: z.string().trim().max(200),
    password: z.string().max(500),
    clearPassword: z.boolean(),
    fromName: z.string().trim().max(100),
    fromAddress: optionalEmail,
    receptionEmail: optionalEmail,
  })
  .superRefine((v, ctx) => {
    if (v.host && !fromAddressFor(v)) {
      ctx.addIssue({ code: 'custom', path: ['fromAddress'], message: 'Enter the address emails are sent from.' })
    }
  })

function parse(fd: FormData): { ok: true; input: EmailSettingsInput } | { ok: false; state: ActionState } {
  const parsed = schema.safeParse({
    host: str(fd, 'host'),
    port: str(fd, 'port') || '587',
    secure: str(fd, 'secure') || 'starttls',
    user: str(fd, 'user'),
    // Not trimmed: a password may start or end with a space.
    password: String(fd.get('password') ?? ''),
    clearPassword: fd.get('clearPassword') === 'on',
    fromName: str(fd, 'fromName'),
    fromAddress: str(fd, 'fromAddress').toLowerCase(),
    receptionEmail: str(fd, 'receptionEmail').toLowerCase(),
  })
  if (!parsed.success) return { ok: false, state: zodFailure(parsed.error) }
  const { secure, fromName, ...rest } = parsed.data
  return { ok: true, input: { ...rest, secure: secure === 'tls', fromName: fromName || DEFAULT_FROM_NAME } }
}

export async function saveEmail(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const p = parse(fd)
  if (!p.ok) return p.state
  const { before, after } = await saveEmailSettings(p.input, user.id)
  await audit(user, 'settings.update', 'settings', 'email', { before: redactEmailSettings(before), after: redactEmailSettings(after) })
  revalidatePath('/admin/settings', 'layout')
  if (!after.host) return success('Saved. Email is off: with no SMTP server, emails are logged as “skipped”.')
  return success('Email settings saved. Use “Send test email” to check they work.')
}

/** Logs in with the form's values (saved or not) and sends a test email to the signed-in owner. */
export async function testEmail(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const p = parse(fd)
  if (!p.ok) return p.state
  const config = configFromInput(p.input, await readStoredEmailSettings())
  if (emailDisabled()) return failure('Email is turned off on this server (DISABLE_EMAIL), so nothing can be sent.')
  if (config.passwordUnreadable) return failure('The saved password can no longer be read (APP_TOKEN_SECRET changed). Enter it again.', { password: 'Enter the password again.' })
  if (!(await emailConfigured(config))) return failure('Enter the SMTP server and the From address first.')
  const { html, text } = emailLayout({
    preheader: 'Your email settings work.',
    heading: 'Test email',
    intro: `This is a test from the KeshDerma admin, sent by ${user.email}. If you can read it, booking confirmations, receipts and staff emails will go out too.`,
    rows: [
      ['SMTP server', `${config.host}:${config.port}`],
      ['From', config.from],
    ],
    footer: 'Sent from Admin → Settings → Email.',
    siteUrl: env.siteUrl,
  })
  const result = await sendTestEmail(config, user.email, { subject: 'KeshDerma test email', html, text })
  if (!result.ok) return failure(`Sending failed: ${result.error ?? 'unknown error'}`)
  return success(`Test email sent to ${user.email}. Check the inbox (and spam). These settings aren’t saved until you click Save.`)
}
