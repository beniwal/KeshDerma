import type { Metadata } from 'next'
import Link from 'next/link'
import { requireRole } from '@/lib/auth/staff'
import { whatsappConfigured } from '@/lib/integration-settings'
import { emailConfigured } from '@/lib/email-settings'
import { PageHeader, StatusChip, Chip, EmptyState, Pagination, Input, Select } from '@/components/admin/ui'
import { formatDate } from '@/lib/format'
import { ActionForm } from '@/components/booking/admin/forms'
import { retryMessage } from './actions'
import { canRetryNotifications, listNotifications, maskPayload, parseNotificationFilters } from '@/lib/notify/admin'

export const metadata: Metadata = { title: 'Messages log' }
export const instant = false

const PAGE_SIZE = 40
const CHANNEL_LABELS = { whatsapp: 'WhatsApp', email: 'Email', push: 'App push', sms: 'SMS' } as const
const STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

export default async function NotificationsPage({ searchParams }: PageProps<'/admin/notifications'>) {
  const user = await requireRole('notifications')
  const sp = await searchParams
  const f = parseNotificationFilters(sp)
  const channel = f.channel ?? ''
  const status = f.status ?? ''
  const template = f.template ?? ''
  const q = f.q
  const page = Math.max(1, Number(one(sp.page)) || 1)
  const [{ rows, count: total, failedThisWeek: failed }, whatsappOn, emailOn] = await Promise.all([listNotifications(f, page, PAGE_SIZE), whatsappConfigured(), emailConfigured()])
  const canRetry = canRetryNotifications(user)
  const params = { ...(channel ? { channel } : {}), ...(status ? { status } : {}), ...(template ? { template } : {}), ...(q ? { q } : {}) }

  return (
    <>
      <PageHeader
        title="Messages log"
        description="Every WhatsApp, email and app push the system sent: confirmations, reminders, receipts and alerts. Delivery updates arrive from WhatsApp and Expo automatically."
      />
      {(!whatsappOn || !emailOn) && (
        <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
          {!whatsappOn && 'WhatsApp is not configured, so messages are logged as “skipped”. '}
          {!emailOn && 'Email is not configured, so emails are logged as “skipped”.'}
        </p>
      )}
      {failed > 0 && !status && (
        <Link href="/admin/notifications?status=failed" className="mb-4 block rounded-xl border border-danger/20 bg-danger-50 px-4 py-2.5 text-sm text-danger">
          {failed} message(s) failed in the last 7 days. Review and retry →
        </Link>
      )}
      <form className="mb-4 grid gap-2 rounded-2xl border border-line bg-white p-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]" role="search">
        <Input name="q" defaultValue={q} placeholder="Phone or email" className="h-10" aria-label="Recipient" />
        <Select name="channel" defaultValue={channel} className="h-10" aria-label="Channel">
          <option value="">All channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
          <option value="push">App push</option>
          <option value="sms">SMS</option>
        </Select>
        <Select name="status" defaultValue={status} className="h-10" aria-label="Status">
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Input name="template" defaultValue={template} placeholder="Template e.g. reminder_24h" className="h-10" aria-label="Template" />
        <button className="h-10 rounded-xl bg-green-700 px-4 text-sm font-semibold text-white">Filter</button>
      </form>

      {!rows.length ? (
        <EmptyState title="No messages match" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {rows.map((m) => (
            <li key={m.id} className="px-4 py-3">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm [&::-webkit-details-marker]:hidden">
                  <Chip tone={m.channel === 'whatsapp' ? 'green' : m.channel === 'push' ? 'gold' : 'blue'}>{CHANNEL_LABELS[m.channel]}</Chip>
                  <span className="font-semibold">{m.template.replace(/_/g, ' ')}</span>
                  <span className="text-muted">→ {m.recipient}</span>
                  <span className="ml-auto flex items-center gap-2">
                    <span className="text-xs text-muted">{formatDate(m.created_at, 'dateTime')}</span>
                    <StatusChip status={m.status} />
                  </span>
                </summary>
                <div className="mt-3 space-y-3 text-sm">
                  {m.error && <p className="rounded-lg bg-danger-50 px-3 py-2 text-danger">{m.error}</p>}
                  <p className="text-xs text-muted">
                    Attempts: {m.attempts} · updated {formatDate(m.updated_at, 'dateTime')}
                    {m.appointment_id && (
                      <>
                        {' · '}
                        <Link href={`/admin/appointments/${m.appointment_id}`} className="font-semibold text-green-800 underline">
                          appointment
                        </Link>
                      </>
                    )}
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-cream p-3 text-xs">{JSON.stringify(maskPayload(m.payload), null, 2)}</pre>
                  {canRetry && m.channel === 'whatsapp' && m.status === 'failed' && (
                    <ActionForm action={retryMessage.bind(null, m.id)} submit="Retry" variant="light" pendingLabel="Sending…" noticeFirst={false} />
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => `/admin/notifications?${new URLSearchParams({ ...params, page: String(p) })}`} />
    </>
  )
}
