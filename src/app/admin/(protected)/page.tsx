import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus, Link2, PenLine, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { requireRole, can } from '@/lib/auth/staff'
import { getDashboard } from '@/lib/admin/dashboard'
import { PageHeader, Card, Stat, StatusChip, EmptyState, Chip } from '@/components/admin/ui'
import { formatDate, formatINR } from '@/lib/format'
import { utcToIstParts } from '@/lib/time'
import { tx } from '@/lib/i18n-text'

export const metadata: Metadata = { title: 'Dashboard' }
export const instant = false

function greeting(): string {
  const { minutes } = utcToIstParts(new Date())
  if (minutes < 12 * 60) return 'Good morning'
  if (minutes < 17 * 60) return 'Good afternoon'
  return 'Good evening'
}

export default async function DashboardPage() {
  const user = await requireRole('dashboard')
  const d = await getDashboard(user)
  const { appointments: todays, alerts, money } = d

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.fullName.split(' ')[0]}`}
        description={`${formatDate(new Date(), 'weekdayDate')} · ${d.upcoming} appointment(s) still to come today`}
        actions={
          <>
            {can(user, 'appointments') && user.role !== 'doctor' && (
              <Link href="/admin/appointments/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
                <CalendarPlus className="size-4" aria-hidden /> New walk-in
              </Link>
            )}
            {can(user, 'paymentsEdit') && (
              <Link href="/admin/payments/links/new" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
                <Link2 className="size-4" aria-hidden /> Payment link
              </Link>
            )}
            {can(user, 'content') && (
              <Link href="/admin/content/blog/new" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
                <PenLine className="size-4" aria-hidden /> New post
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Today's bookings" value={todays.length} hint={`${d.arrived} arrived`} href="/admin/appointments" />
        {money ? (
          <>
            <Stat label="Collected today" value={formatINR(money.today_paise)} tone="green" href="/admin/payments" />
            <Stat label="This month" value={formatINR(money.month_paise)} tone="green" href="/admin/payments?tab=totals" />
          </>
        ) : (
          <Stat label="Completed today" value={d.completed} tone="green" />
        )}
        {d.newEnquiries !== null ? (
          <Stat label="New enquiries" value={d.newEnquiries} tone={d.newEnquiries > 0 ? 'gold' : 'neutral'} href="/admin/enquiries" />
        ) : (
          <Stat label="Feedback waiting" value={d.pendingFeedback ?? 0} href="/admin/feedback" />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Today's appointments" actions={<Link href="/admin/appointments" className="text-sm font-semibold text-green-800">All →</Link>} padded={false}>
          {todays.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No appointments today" description="New online bookings and walk-ins will appear here." />
            </div>
          ) : (
            <ol className="divide-y divide-line">
              {todays.map((a) => {
                const { patient, service } = a
                return (
                  <li key={a.id}>
                    <Link href={`/admin/appointments/${a.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-ivory/70">
                      <span className="w-16 shrink-0 text-sm font-semibold tabular-nums text-green-900">{formatDate(a.start_at, 'time')}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{patient?.name ?? 'Patient'}</span>
                        <span className="block truncate text-xs text-muted">
                          {tx(service?.name, 'en')} · {a.mode === 'video' ? 'Video' : 'In clinic'} · {a.payment_mode === 'online' ? 'Prepaid' : 'Pay at clinic'}
                        </span>
                      </span>
                      {a.arrived_at && a.status === 'confirmed' ? <Chip tone="blue">arrived</Chip> : <StatusChip status={a.status} />}
                    </Link>
                  </li>
                )
              })}
            </ol>
          )}
        </Card>

        <Card title="Needs attention">
          {alerts.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-green-800">
              <CheckCircle2 className="size-4" aria-hidden /> All clear.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {alerts.map((a) => (
                <li key={a.kind}>
                  <Link
                    href={a.href}
                    className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${a.tone === 'danger' ? 'border-danger/20 bg-danger-50 text-danger' : 'border-gold-200 bg-gold-50 text-gold-800'}`}
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {a.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
