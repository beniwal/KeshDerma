import 'server-only'
import { and, asc, count, eq, gt, gte, inArray, lt, type SQL } from 'drizzle-orm'
import type { MySqlTable } from 'drizzle-orm/mysql-core'
import { db, appointments, content_pages, enquiries, notification_log, payments, testimonials } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { can, doctorScope, type StaffUser } from '@/lib/auth/staff-core'
import { istDayRange, istToday } from '@/lib/time'
import { getClinicFresh } from '@/lib/settings'
import { defaultClinic } from '@/config/site'

/**
 * The admin home screen (web dashboard and the admin app): today's appointments, money, counts and
 * what needs attention. What each part shows depends on the role; doctors see only their own diary.
 */
export type DashboardAlert = {
  kind: 'failed_payments' | 'failed_messages' | 'expiring_holds' | 'needs_review' | 'sample_testimonials' | 'placeholder_clinic'
  tone: 'danger' | 'gold'
  text: string
  /** Where the admin panel shows the detail. */
  href: string
}

async function countWhere(table: MySqlTable, where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ n: count() }).from(table).where(where)
  return Number(row?.n ?? 0)
}

export async function getDashboard(user: StaffUser) {
  const scope = doctorScope(user)
  const mine = scope ? eq(appointments.doctor_id, scope.doctorId) : undefined
  const today = istToday()
  const { start, end } = istDayRange(today)
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`)
  const t = Date.now()
  const now = iso(t)
  const weekAgo = iso(t - 7 * 86_400_000)
  const soon = iso(t + 3 * 60_000)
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
  const sum = (rows: { amount_paise: number; refunded_paise: number }[]) => rows.reduce((s, r) => s + r.amount_paise - (r.refunded_paise ?? 0), 0)
  const money = showMoney
    ? {
        today_paise: sum(
          await db
            .select(paid)
            .from(payments)
            .where(and(eq(payments.status, 'captured'), gte(payments.paid_at, iso(start)), lt(payments.paid_at, iso(end)))),
        ),
        month_paise: sum(
          await db
            .select(paid)
            .from(payments)
            .where(and(inArray(payments.status, ['captured', 'partially_refunded']), gte(payments.paid_at, iso(monthStart)))),
        ),
      }
    : null

  const newEnquiries = can(user, 'enquiries') ? await countWhere(enquiries, eq(enquiries.status, 'new')) : null
  const pendingFeedback = can(user, 'feedback') ? await countWhere(testimonials, eq(testimonials.status, 'pending')) : null
  const failedPayments = showMoney ? await countWhere(payments, and(eq(payments.status, 'failed'), gte(payments.created_at, weekAgo))) : 0
  const failedMessages = can(user, 'notifications')
    ? await countWhere(notification_log, and(eq(notification_log.status, 'failed'), gte(notification_log.created_at, weekAgo)))
    : 0
  const expiringHolds = await countWhere(
    appointments,
    and(eq(appointments.status, 'held'), lt(appointments.hold_expires_at, soon), gt(appointments.hold_expires_at, now), mine),
  )
  const needsReview = can(user, 'content') ? await countWhere(content_pages, eq(content_pages.needs_review, true)) : 0
  const samples = can(user, 'feedback') ? await countWhere(testimonials, and(eq(testimonials.is_sample, true), eq(testimonials.status, 'approved'))) : 0
  const clinic = user.role === 'owner' ? await getClinicFresh() : null

  const alerts: DashboardAlert[] = []
  if (failedPayments > 0) alerts.push({ kind: 'failed_payments', tone: 'danger', text: `${failedPayments} failed payment(s) in the last 7 days`, href: '/admin/payments?status=failed' })
  if (failedMessages > 0) alerts.push({ kind: 'failed_messages', tone: 'danger', text: `${failedMessages} WhatsApp/email message(s) failed to send`, href: '/admin/notifications?status=failed' })
  if (expiringHolds > 0) alerts.push({ kind: 'expiring_holds', tone: 'gold', text: `${expiringHolds} held slot(s) expire in the next few minutes without payment`, href: '/admin/appointments?status=held' })
  if (needsReview > 0) alerts.push({ kind: 'needs_review', tone: 'gold', text: `${needsReview} medical page(s) are waiting for the doctor's review`, href: '/admin/content/pages?review=1' })
  if (samples > 0) alerts.push({ kind: 'sample_testimonials', tone: 'gold', text: `${samples} sample testimonial(s) are live — replace them with real patient feedback before launch`, href: '/admin/feedback' })
  if (clinic && (clinic.phone === defaultClinic.phone || clinic.address.city === defaultClinic.address.city)) {
    alerts.push({ kind: 'placeholder_clinic', tone: 'gold', text: 'Clinic phone, address or city still use placeholder values', href: '/admin/settings' })
  }

  return {
    date: today,
    appointments: todays,
    upcoming: todays.filter((a) => a.status === 'confirmed' || a.status === 'held').length,
    arrived: todays.filter((a) => a.arrived_at).length,
    completed: todays.filter((a) => a.status === 'completed').length,
    money,
    newEnquiries,
    pendingFeedback,
    alerts,
  }
}
export type Dashboard = Awaited<ReturnType<typeof getDashboard>>
