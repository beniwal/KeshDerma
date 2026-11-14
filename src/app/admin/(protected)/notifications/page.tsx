import type { Metadata } from 'next'
import Link from 'next/link'
import { requireRole } from '@/lib/auth/staff'
import { sessionDb } from '@/lib/supabase/clients'
import { integrations } from '@/lib/env'
import { PageHeader, StatusChip, Chip, EmptyState, Pagination, Input, Select } from '@/components/admin/ui'
import { formatDate } from '@/lib/format'
import { ActionForm } from '@/components/booking/admin/forms'
import { retryMessage } from './actions'
import { daysAgoISO } from '@/lib/booking/admin'

export const metadata: Metadata = { title: 'Messages log' }
export const instant = false

const PAGE_SIZE = 40
const STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/** Bearer values in stored payloads (manage-link tokens) are masked on screen. */
function maskPayload(payload: unknown): string {
  const clone = JSON.parse(JSON.stringify(payload ?? {})) as Record<string, unknown>
  if (typeof clone.buttonUrlSuffix === 'string' && clone.buttonUrlSuffix.length > 10) clone.buttonUrlSuffix = `${clone.buttonUrlSuffix.slice(0, 6)}…`
  return JSON.stringify(clone, null, 2)
}

export default async function NotificationsPage({ searchParams }: PageProps<'/admin/notifications'>) {
  const user = await requireRole('notifications')
  const sp = await searchParams
  const channel = one(sp.channel) === 'whatsapp' || one(sp.channel) === 'email' ? one(sp.channel) : ''
  const status = (STATUSES as readonly string[]).includes(one(sp.status)) ? one(sp.status) : ''
  const template = /^[a-z0-9_]{2,40}$/.test(one(sp.template)) ? one(sp.template) : ''
  const q = one(sp.q).trim().slice(0, 60)
  const page = Math.max(1, Number(one(sp.page)) || 1)
  const db = await sessionDb()

  let query = db
    .from('notification_log')
    .select('id, channel, template, recipient, status, error, attempts, payload, appointment_id, payment_id, created_at, updated_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (channel) query = query.eq('channel', channel as 'whatsapp' | 'email')
  if (status) query = query.eq('status', status as (typeof STATUSES)[number])
  if (template) query = query.eq('template', template)
  if (q) query = query.ilike('recipient', `%${q.replace(/[%,()*]/g, '')}%`)
  const [{ data: rows, count }, failed] = await Promise.all([
    query,
    db.from('notification_log').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', daysAgoISO(7)),
  ])
  const canRetry = user.role !== 'doctor'
  const params = { ...(channel ? { channel } : {}), ...(status ? { status } : {}), ...(template ? { template } : {}), ...(q ? { q } : {}) }

  return (
    <>
      <PageHeader
        title="Messages log"
        description="Every WhatsApp and email the system sent: confirmations, reminders, receipts and alerts. Delivery updates arrive from WhatsApp automatically."
      />
      {(!integrations.whatsapp || !integrations.email) && (
        <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
          {!integrations.whatsapp && 'WhatsApp is not configured, so messages are logged as “skipped”. '}
          {!integrations.email && 'Email is not configured, so emails are logged as “skipped”.'}
        </p>
      )}
      {(failed.count ?? 0) > 0 && !status && (
        <Link href="/admin/notifications?status=failed" className="mb-4 block rounded-xl border border-danger/20 bg-danger-50 px-4 py-2.5 text-sm text-danger">
          {failed.count} message(s) failed in the last 7 days. Review and retry →
        </Link>
      )}
      <form className="mb-4 grid gap-2 rounded-2xl border border-line bg-white p-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]" role="search">
        <Input name="q" defaultValue={q} placeholder="Phone or email" className="h-10" aria-label="Recipient" />
        <Select name="channel" defaultValue={channel} className="h-10" aria-label="Channel">
          <option value="">All channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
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

      {!rows?.length ? (
        <EmptyState title="No messages match" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {rows.map((m) => (
            <li key={m.id} className="px-4 py-3">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm [&::-webkit-details-marker]:hidden">
                  <Chip tone={m.channel === 'whatsapp' ? 'green' : 'blue'}>{m.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</Chip>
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
                  <pre className="max-h-64 overflow-auto rounded-lg bg-cream p-3 text-xs">{maskPayload(m.payload)}</pre>
                  {canRetry && m.channel === 'whatsapp' && m.status === 'failed' && (
                    <ActionForm action={retryMessage.bind(null, m.id)} submit="Retry" variant="light" pendingLabel="Sending…" noticeFirst={false} />
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => `/admin/notifications?${new URLSearchParams({ ...params, page: String(p) })}`} />
    </>
  )
}
