import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { desc } from 'drizzle-orm'
import { env, integrations } from '@/lib/env'
import { getGoogleConfig, getTurnstileConfig, getWhatsAppConfig, googleCalendarConfigured, googlePlacesConfigured, turnstileConfigured, whatsappConfigured } from '@/lib/integration-settings'
import { db, google_review_snapshots, notification_log, payment_events } from '@/lib/db'
import { Card, Chip } from '@/components/admin/ui'
import { CopyButton } from '@/components/admin/client'
import Link from 'next/link'
import { emailConfigured } from '@/lib/email-settings'
import { formatDate } from '@/lib/format'

export const metadata: Metadata = { title: 'Integrations' }
export const instant = false

type Item = {
  name: string
  ok: boolean
  mode?: string
  purpose: string
  vars?: string[]
  /** Set up in admin instead of environment variables. */
  settingsHref?: string
  /** Still using the server's environment variables (nothing saved in admin yet). */
  fromEnv?: boolean
  urls?: { label: string; url: string }[]
  note?: string
}

export default async function IntegrationsPage() {
  await requireRole('settings')
  const base = env.siteUrl
  const [lastWebhook] = await db
    .select({ received_at: payment_events.received_at, event: payment_events.event })
    .from(payment_events)
    .orderBy(desc(payment_events.received_at))
    .limit(1)
  const [lastReview] = await db
    .select({ fetched_at: google_review_snapshots.fetched_at, error: google_review_snapshots.error })
    .from(google_review_snapshots)
    .orderBy(desc(google_review_snapshots.fetched_at))
    .limit(1)
  const [lastMessage] = await db
    .select({ created_at: notification_log.created_at, status: notification_log.status, channel: notification_log.channel })
    .from(notification_log)
    .orderBy(desc(notification_log.created_at))
    .limit(1)
  const whatsapp = await getWhatsAppConfig()
  const google = await getGoogleConfig()
  const turnstile = await getTurnstileConfig()
  const whatsappOn = await whatsappConfigured(whatsapp)
  const emailOn = await emailConfigured()
  const calendarOn = await googleCalendarConfigured(google)
  const placesOn = await googlePlacesConfigured(google)
  const turnstileOn = await turnstileConfigured(turnstile)
  const rzMode = env.razorpay.keyId?.startsWith('rzp_live_') ? 'live' : env.razorpay.keyId ? 'test' : 'not set'

  const items: Item[] = [
    {
      name: 'Razorpay',
      ok: integrations.razorpay && Boolean(env.razorpay.webhookSecret),
      mode: rzMode,
      purpose: 'Online payments (UPI, cards, netbanking), payment links and refunds.',
      vars: ['NEXT_PUBLIC_RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
      urls: [{ label: 'Webhook URL', url: `${base}/api/razorpay/webhook` }],
      note: lastWebhook ? `Last webhook ${formatDate(lastWebhook.received_at, 'dateTime')} (${lastWebhook.event}).` : 'No webhooks received yet. Events: payment.captured, payment.failed, order.paid, refund.processed, refund.failed, payment_link.paid.',
    },
    {
      name: 'WhatsApp Cloud API',
      ok: whatsappOn,
      purpose: 'Booking confirmations, reminders, payment links and staff alerts. Templates must be approved in WhatsApp Manager (see docs/whatsapp-templates.md).',
      settingsHref: '/admin/settings/integrations/whatsapp',
      fromEnv: whatsapp.source === 'env' && whatsappOn,
      urls: [{ label: 'Webhook URL', url: `${base}/api/whatsapp/webhook` }],
      note: lastMessage ? `Last message ${formatDate(lastMessage.created_at, 'dateTime')} (${lastMessage.channel}, ${lastMessage.status}).` : undefined,
    },
    {
      name: 'Email (SMTP)',
      ok: emailOn,
      purpose: 'Confirmation emails with calendar invites, receipts and invoices, plus staff invitations and password resets.',
      settingsHref: '/admin/settings/email',
      note: 'With your own domain, set up SPF and DKIM so emails don\u2019t land in spam.',
    },
    {
      name: 'Google Calendar',
      ok: calendarOn,
      purpose: "Adds confirmed appointments to the doctor's calendar and hides slots when the doctor is busy.",
      settingsHref: '/admin/settings/integrations/google',
      fromEnv: google.source === 'env' && calendarOn,
      note: "Share the doctor's calendar with the service account email (Make changes to events), then enter the calendar ID in Schedule & holidays.",
    },
    {
      name: 'Google reviews (Places API)',
      ok: placesOn,
      purpose: 'Shows your Google rating and recent reviews on the website. Refreshed every 6 hours.',
      settingsHref: '/admin/settings/integrations/google',
      fromEnv: google.source === 'env' && placesOn,
      note: lastReview ? `Last refresh ${formatDate(lastReview.fetched_at, 'dateTime')}${lastReview.error ? ` — error: ${lastReview.error}` : ''}.` : 'Also set the Google Place ID under Clinic.',
    },
    {
      name: 'Cloudflare Turnstile',
      ok: turnstileOn,
      purpose: 'Invisible spam protection on public forms.',
      settingsHref: '/admin/settings/integrations/turnstile',
      fromEnv: turnstile.source === 'env' && turnstileOn,
    },
    {
      name: 'Scheduled jobs',
      ok: Boolean(env.cronSecret),
      purpose: 'Reminders (every 10 min), releasing unpaid holds (every minute), scheduled blog posts (every 15 min), Google reviews (every 6 h). Run by the site itself once CRON_SECRET is set.',
      vars: ['CRON_SECRET', 'DISABLE_SCHEDULER'],
      note: 'To call the jobs from an external cron instead, set DISABLE_SCHEDULER=1 and POST to /api/cron/expire-holds, /api/cron/reminders, /api/cron/publish-scheduled and /api/cron/reviews with the header Authorization: Bearer <CRON_SECRET>.',
    },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {items.map((it) => (
        <Card
          key={it.name}
          title={it.name}
          actions={<Chip tone={it.ok ? 'green' : 'gold'}>{it.ok ? (it.mode ? `connected · ${it.mode}` : 'connected') : 'not configured'}</Chip>}
        >
          <p className="text-sm text-muted">{it.purpose}</p>
          {it.settingsHref && (
            <Link href={it.settingsHref} className="mt-3 inline-block text-sm font-semibold text-green-800 hover:underline">
              {it.ok ? 'Change settings' : 'Set up'} →
            </Link>
          )}
          {it.fromEnv && <p className="mt-2 text-xs text-muted">Using the server’s environment variables. Save the settings here to manage them in admin.</p>}
          {it.vars && (
            <>
              <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">Environment variables</p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {it.vars.map((v) => (
                  <li key={v}>
                    <code className="rounded bg-cream px-1.5 py-0.5 text-xs">{v}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
          {it.urls?.map((u) => (
            <div key={u.url} className="mt-3 flex items-center gap-2 text-xs">
              <span className="text-muted">{u.label}:</span>
              <code className="min-w-0 flex-1 truncate rounded bg-cream px-1.5 py-0.5">{u.url}</code>
              <CopyButton text={u.url} />
            </div>
          ))}
          {it.note && <p className="mt-3 text-xs text-muted">{it.note}</p>}
          {!it.ok && <p className="mt-3 text-xs text-gold-800">Until configured, this feature runs in development mode and logs instead of sending.</p>}
        </Card>
      ))}
      <p className="text-xs text-muted lg:col-span-2">Email, WhatsApp, Google and Turnstile are set up in admin, with passwords and keys stored encrypted and never shown again. Razorpay keys and the scheduler secret stay as environment variables on the server.</p>
    </div>
  )
}
