import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { DEFAULT_FROM_NAME, emailConfigured, emailDisabled, getEmailConfig, readStoredEmailSettings } from '@/lib/email-settings'
import { env } from '@/lib/env'
import { EmailForm, type EmailFormValues } from './EmailForm'

export const metadata: Metadata = { title: 'Email' }
export const instant = false

export default async function EmailSettingsPage() {
  await requireRole('settings')
  const stored = await readStoredEmailSettings()
  const config = await getEmailConfig()
  // Before anything is saved here, prefill from the SMTP_* variables (without the password).
  const values: EmailFormValues = stored
    ? {
        host: stored.host,
        port: stored.port,
        secure: stored.secure,
        user: stored.user,
        fromName: stored.fromName,
        fromAddress: stored.fromAddress,
        receptionEmail: stored.receptionEmail,
      }
    : {
        host: env.email.host ?? '',
        port: env.email.port,
        secure: env.email.secure,
        user: env.email.user ?? '',
        fromName: DEFAULT_FROM_NAME,
        fromAddress: env.email.from.match(/<([^>]+)>/)?.[1] ?? '',
        receptionEmail: env.email.receptionEmail ?? '',
      }
  return (
    <EmailForm
      values={values}
      hasPassword={Boolean(stored?.password)}
      envPassword={!stored && Boolean(env.email.password)}
      passwordUnreadable={config.passwordUnreadable}
      source={config.source}
      active={await emailConfigured(config)}
      disabled={emailDisabled()}
    />
  )
}
