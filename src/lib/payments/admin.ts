import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, ne, not, or, type SQL } from 'drizzle-orm'
import { db, appointments, patients, payments, refunds } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { iso } from '@/lib/db/time'
import type { Enums } from '@/lib/db/types'
import { doctorScope, requireRole } from '@/lib/auth/staff'
import { addDays, istDayRange, istToday, isISODate, type ISODate } from '@/lib/time'
import { aggregateDaily, METHODS, type DayTotals } from './reports'
import { normalizePhone } from '@/lib/phone'

/**
 * Admin read models for the signed-in staff member. A doctor sees only payments for their own
 * appointments (and, as before, no refund rows); owner and reception see everything.
 */
export type PaymentStatus = Enums['payment_status']

type Scope = ReturnType<typeof doctorScope>

async function viewerScope(): Promise<Scope> {
  return doctorScope(await requireRole('payments'))
}

/** Appointment ids a doctor may see (subquery). */
const doctorAppointmentIds = (doctorId: string) => db.select({ id: appointments.id }).from(appointments).where(eq(appointments.doctor_id, doctorId))

export const PAYMENT_STATUSES: PaymentStatus[] = ['created', 'authorized', 'captured', 'failed', 'partially_refunded', 'refunded', 'cancelled']
export const PROVIDERS = ['razorpay', 'cash', 'manual'] as const

export type PaymentFilters = {
  status: PaymentStatus | 'all' | 'paid'
  method: (typeof METHODS)[number] | 'all'
  provider: (typeof PROVIDERS)[number] | 'all'
  from: ISODate | null
  to: ISODate | null
  q: string
  links: boolean
}

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '')

export function parsePaymentFilters(sp: Record<string, string | string[] | undefined>): PaymentFilters {
  const status = one(sp.status)
  const method = one(sp.method)
  const provider = one(sp.provider)
  const from = one(sp.from)
  const to = one(sp.to)
  return {
    status: (PAYMENT_STATUSES as string[]).includes(status) || status === 'paid' ? (status as PaymentFilters['status']) : 'all',
    method: (METHODS as readonly string[]).includes(method) ? (method as PaymentFilters['method']) : 'all',
    provider: (PROVIDERS as readonly string[]).includes(provider) ? (provider as PaymentFilters['provider']) : 'all',
    from: isISODate(from) ? from : null,
    to: isISODate(to) ? to : null,
    q: one(sp.q).slice(0, 60),
    links: false,
  }
}

/** Query string for a filter set (used by pagination and CSV export links). */
export function filtersQuery(f: PaymentFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams()
  if (f.status !== 'all') p.set('status', f.status)
  if (f.method !== 'all') p.set('method', f.method)
  if (f.provider !== 'all') p.set('provider', f.provider)
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  if (f.q) p.set('q', f.q)
  for (const [k, v] of Object.entries(extra)) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

const PAYMENT_LIST_COLUMNS = {
  id: true,
  created_at: true,
  paid_at: true,
  status: true,
  method: true,
  provider: true,
  amount_paise: true,
  refunded_paise: true,
  purpose: true,
  currency: true,
  razorpay_order_id: true,
  razorpay_payment_id: true,
  razorpay_payment_link_id: true,
  payment_link_url: true,
  link_expires_at: true,
  attempts: true,
  failure_reason: true,
  receipt_sent_at: true,
  appointment_id: true,
  patient_id: true,
} as const

/** Resolve the search box: booking ref, phone number, Razorpay id or patient name. */
async function searchIds(q: string, scope: Scope): Promise<{ appointmentIds?: string[]; patientIds?: string[]; providerId?: string } | null> {
  if (!q) return null
  if (/^(pay|order|plink|mock)_[A-Za-z0-9_]+$/.test(q)) return { providerId: q }
  if (/^[A-Za-z0-9]{8}$/.test(q) && /\d/.test(q)) {
    const rows = db.select({ id: appointments.id }).from(appointments).where(eq(appointments.ref, q.toUpperCase())).all()
    if (rows.length) return { appointmentIds: rows.map((r) => r.id) }
  }
  // A doctor searches only among patients who have an appointment with them.
  const mine = scope
    ? inArray(patients.id, db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId)))
    : undefined
  const phone = normalizePhone(q)
  const digits = q.replace(/\D/g, '')
  if (phone || digits.length >= 5) {
    const rows = db
      .select({ id: patients.id })
      .from(patients)
      .where(and(contains(patients.phone, (phone ?? digits).replace(/^\+/, '').slice(-10)), mine))
      .limit(50)
      .all()
    return { patientIds: rows.map((r) => r.id) }
  }
  const rows = db
    .select({ id: patients.id })
    .from(patients)
    .where(and(contains(patients.name, q), mine))
    .limit(50)
    .all()
  return { patientIds: rows.map((r) => r.id) }
}

export async function listPayments(f: PaymentFilters, page: number, pageSize: number) {
  const scope = await viewerScope()
  const where: (SQL | undefined)[] = []
  if (scope) where.push(inArray(payments.appointment_id, doctorAppointmentIds(scope.doctorId)))
  if (f.links) where.push(isNotNull(payments.razorpay_payment_link_id))
  if (f.status === 'paid') where.push(inArray(payments.status, ['captured', 'partially_refunded', 'refunded']))
  else if (f.status !== 'all') where.push(eq(payments.status, f.status))
  if (f.provider !== 'all') where.push(eq(payments.provider, f.provider))
  if (f.method === 'other') where.push(not(inArray(payments.method, ['upi', 'card', 'netbanking', 'wallet', 'cash'])))
  else if (f.method !== 'all') where.push(eq(payments.method, f.method))
  if (f.from) where.push(gte(payments.created_at, iso(istDayRange(f.from).start)))
  if (f.to) where.push(lt(payments.created_at, iso(istDayRange(f.to).end)))
  const ids = await searchIds(f.q, scope)
  if (ids?.providerId) {
    const v = ids.providerId
    where.push(or(eq(payments.razorpay_payment_id, v), eq(payments.razorpay_order_id, v), eq(payments.razorpay_payment_link_id, v)))
  } else if (ids?.appointmentIds) {
    where.push(inArray(payments.appointment_id, ids.appointmentIds))
  } else if (ids?.patientIds) {
    where.push(inArray(payments.patient_id, ids.patientIds))
  }
  const w = and(...where)
  const rows = await db.query.payments.findMany({
    columns: PAYMENT_LIST_COLUMNS,
    with: {
      appointment: { columns: { ref: true, start_at: true, status: true } },
      patient: { columns: { name: true, phone: true, email: true } },
    },
    where: w,
    orderBy: [desc(payments.created_at)],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  })
  const total = db.select({ n: count() }).from(payments).where(w).get()!.n
  return { rows, count: total }
}
export type PaymentListRow = Awaited<ReturnType<typeof listPayments>>['rows'][number]

// ----------------------------------------------------------------------------- daily totals

export { aggregateDaily, csvResponse, METHODS, methodBucket, toCsv, type DayTotals } from './reports'

export function defaultRange(days = 14): { from: ISODate; to: ISODate } {
  const to = istToday()
  return { from: addDays(to, -(days - 1)), to }
}

export async function dailyTotals(from: ISODate, to: ISODate): Promise<DayTotals[]> {
  const scope = await viewerScope()
  const start = iso(istDayRange(from).start)
  const end = iso(istDayRange(to).end)
  const pays = db
    .select({ paid_at: payments.paid_at, amount_paise: payments.amount_paise, method: payments.method })
    .from(payments)
    .where(
      and(
        inArray(payments.status, ['captured', 'partially_refunded', 'refunded']),
        gte(payments.paid_at, start),
        lt(payments.paid_at, end),
        scope ? inArray(payments.appointment_id, doctorAppointmentIds(scope.doctorId)) : undefined,
      ),
    )
    .orderBy(asc(payments.paid_at))
    .all()
  // Refund rows are for owner and reception only (doctors never saw them).
  const refundRows = scope
    ? []
    : db
        .select({ created_at: refunds.created_at, amount_paise: refunds.amount_paise })
        .from(refunds)
        .where(and(ne(refunds.status, 'failed'), gte(refunds.created_at, start), lt(refunds.created_at, end)))
        .orderBy(asc(refunds.created_at))
        .all()
  return aggregateDaily(from, to, pays, refundRows)
}
