import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus, Link2, PenLine, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { and, asc, count, eq, gt, gte, inArray, lt, type SQL } from 'drizzle-orm'
import type { SQLiteTable } from 'drizzle-orm/sqlite-core'
import { requireRole, can, doctorScope } from '@/lib/auth/staff'
import { db, appointments, content_pages, enquiries, notification_log, payments, testimonials } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { PageHeader, Card, Stat, StatusChip, EmptyState, Chip } from '@/components/admin/ui'
import { formatDate, formatINR } from '@/lib/format'
import { istDayRange, istToday, utcToIstParts } from '@/lib/time'
import { tx } from '@/lib/i18n-text'
import { getClinicFresh } from '@/lib/settings'
import { defaultClinic } from '@/config/site'

export const metadata: Metadata = { title: 'Dashboard' }
export const instant = false

/** Request-time windows for the alerts (kept out of the component body). */
function timeWindows() {
  const t = Date.now()
  return {
    now: new Date(t).toISOString(),
    weekAgo: new Date(t - 7 * 86400_000).toISOString(),
    soon: new Date(t + 3 * 60_000).toISOString(),
  }
}

function greeting(): string {
  const { minutes } = utcToIstParts(new Date())
  if (minutes < 12 * 60) return 'Good morning'
  if (minutes < 17 * 60) return 'Good afternoon'
  return 'Good evening'
}

function countWhere(table: SQLiteTable, where: SQL | undefined): number {
  return db.select({ n: count() }).from(table).where(where).get()?.n ?? 0
}

export default async function DashboardPage() {
  const user = await requireRole('dashboard')
  // Doctors see only their own appointments; everything else is gated by permission below.
  const scope = doctorScope(user)
  const mine = scope ? eq(appointments.doctor_id, scope.doctorId) : undefined
  const today = istToday()
  const { start, end } = istDayRange(today)
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`)
  const { weekAgo, soon, now } = timeWindows()
  const showMoney = can(user, 'paymentsEdit')

  const todays = await db.query.appointments.findMany({
    columns: { id: true, ref: true, start_at: true, status: true, mode: true, arrived_at: true, payment_mode: true },
    with: { patient: { columns: { name: true, phone: true } }, service: { columns: { name: true } } },
    where: and(
      gte(appointments.start_at, iso(start)),
      lt(appointments.start_at, iso(end)),
      inArray(appointments.status, ['held', 'confirmed', 'completed', 'no_show']),
      mine,
    ),
    orderBy: [asc(appointments.start_at)],
  })
  const paid = { amount_paise: payments.amount_paise, refunded_paise: payments.refunded_paise }
  const payToday = showMoney
    ? db
        .select(paid)
        .from(payments)
        .where(and(eq(payments.status, 'captured'), gte(payments.paid_at, iso(start)), lt(payments.paid_at, iso(end))))
        .all()
    : []
  const payMonth = showMoney
    ? db
        .select(paid)
        .from(payments)
        .where(and(inArray(payments.status, ['captured', 'partially_refunded']), gte(payments.paid_at, iso(monthStart))))
        .all()
    : []
  const newEnquiries = can(user, 'enquiries') ? countWhere(enquiries, eq(enquiries.status, 'new')) : 0
  const pendingFeedback = can(user, 'feedback') ? countWhere(testimonials, eq(testimonials.status, 'pending')) : 0
  const failedPayments = showMoney ? countWhere(payments, and(eq(payments.status, 'failed'), gte(payments.created_at, weekAgo))) : 0
  const failedMessages = can(user, 'notifications')
    ? countWhere(notification_log, and(eq(notification_log.status, 'failed'), gte(notification_log.created_at, weekAgo)))
    : 0
  const expiringHolds = countWhere(
    appointments,
    and(eq(appointments.status, 'held'), lt(appointments.hold_expires_at, soon), gt(appointments.hold_expires_at, now), mine),
  )
  const needsReview = can(user, 'content') ? countWhere(content_pages, eq(content_pages.needs_review, true)) : 0
  const samples = can(user, 'feedback') ? countWhere(testimonials, and(eq(testimonials.is_sample, true), eq(testimonials.status, 'approved'))) : 0
  const clinic = user.role === 'owner' ? await getClinicFresh() : null

  const sum = (rows: { amount_paise: number; refunded_paise: number }[]) => rows.reduce((s, r) => s + r.amount_paise - (r.refunded_paise ?? 0), 0)

  const upcoming = todays.filter((a) => a.status === 'confirmed' || a.status === 'held')

  const alerts: { tone: 'danger' | 'gold'; text: string; href: string }[] = []
  if (failedPayments > 0) alerts.push({ tone: 'danger', text: `${failedPayments} failed payment(s) in the last 7 days`, href: '/admin/payments?status=failed' })
  if (failedMessages > 0) alerts.push({ tone: 'danger', text: `${failedMessages} WhatsApp/email message(s) failed to send`, href: '/admin/notifications?status=failed' })
  if (expiringHolds > 0) alerts.push({ tone: 'gold', text: `${expiringHolds} held slot(s) expire in the next few minutes without payment`, href: '/admin/appointments?status=held' })
  if (needsReview > 0) alerts.push({ tone: 'gold', text: `${needsReview} medical page(s) are waiting for the doctor's review`, href: '/admin/content/pages?review=1' })
  if (samples > 0) alerts.push({ tone: 'gold', text: `${samples} sample testimonial(s) are live — replace them with real patient feedback before launch`, href: '/admin/feedback' })
  if (clinic && (clinic.phone === defaultClinic.phone || clinic.address.city === defaultClinic.address.city)) {
    alerts.push({ tone: 'gold', text: 'Clinic phone, address or city still use placeholder values', href: '/admin/settings' })
  }

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.fullName.split(' ')[0]}`}
        description={`${formatDate(new Date(), 'weekdayDate')} · ${upcoming.length} appointment(s) still to come today`}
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
        <Stat label="Today's bookings" value={todays.length} hint={`${todays.filter((a) => a.arrived_at).length} arrived`} href="/admin/appointments" />
        {showMoney ? (
          <>
            <Stat label="Collected today" value={formatINR(sum(payToday))} tone="green" href="/admin/payments" />
            <Stat label="This month" value={formatINR(sum(payMonth))} tone="green" href="/admin/payments?tab=totals" />
          </>
        ) : (
          <Stat label="Completed today" value={todays.filter((a) => a.status === 'completed').length} tone="green" />
        )}
        {can(user, 'enquiries') ? (
          <Stat label="New enquiries" value={newEnquiries} tone={newEnquiries > 0 ? 'gold' : 'neutral'} href="/admin/enquiries" />
        ) : (
          <Stat label="Feedback waiting" value={pendingFeedback} href="/admin/feedback" />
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
              {alerts.map((a, i) => (
                <li key={i}>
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
