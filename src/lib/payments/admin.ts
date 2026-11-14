import 'server-only'
import { sessionDb } from '@/lib/supabase/clients'
import { addDays, istDayRange, istToday, isISODate, type ISODate } from '@/lib/time'
import { aggregateDaily, METHODS, type DayTotals } from './reports'
import { normalizePhone } from '@/lib/phone'
import type { Database } from '@/lib/supabase/database.types'

/** Admin read models. Reads use the staff session so RLS scopes doctors to their own patients. */
type Session = Awaited<ReturnType<typeof sessionDb>>
export type PaymentStatus = Database['public']['Enums']['payment_status']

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

export const PAYMENT_LIST_SELECT =
  'id, created_at, paid_at, status, method, provider, amount_paise, refunded_paise, purpose, currency, razorpay_order_id, razorpay_payment_id, razorpay_payment_link_id, payment_link_url, link_expires_at, attempts, failure_reason, receipt_sent_at, appointment_id, patient_id, appointments(ref, start_at, status), patients(name, phone, email)'

/** Resolve the search box: booking ref, phone number, Razorpay id or patient name. */
async function searchIds(db: Session, q: string): Promise<{ appointmentIds?: string[]; patientIds?: string[]; providerId?: string } | null> {
  if (!q) return null
  if (/^(pay|order|plink|mock)_[A-Za-z0-9_]+$/.test(q)) return { providerId: q }
  if (/^[A-Za-z0-9]{8}$/.test(q) && /\d/.test(q)) {
    const { data } = await db.from('appointments').select('id').eq('ref', q.toUpperCase())
    if (data?.length) return { appointmentIds: data.map((r) => r.id) }
  }
  const phone = normalizePhone(q)
  const digits = q.replace(/\D/g, '')
  if (phone || digits.length >= 5) {
    const { data } = await db
      .from('patients')
      .select('id')
      .like('phone', `%${(phone ?? digits).replace(/^\+/, '').slice(-10)}%`)
      .limit(50)
    return { patientIds: (data ?? []).map((r) => r.id) }
  }
  const { data } = await db.from('patients').select('id').ilike('name', `%${q.replace(/[%_,()]/g, '')}%`).limit(50)
  return { patientIds: (data ?? []).map((r) => r.id) }
}

export async function listPayments(f: PaymentFilters, page: number, pageSize: number) {
  const db = await sessionDb()
  let query = db
    .from('payments')
    .select(PAYMENT_LIST_SELECT, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)
  if (f.links) query = query.not('razorpay_payment_link_id', 'is', null)
  if (f.status === 'paid') query = query.in('status', ['captured', 'partially_refunded', 'refunded'])
  else if (f.status !== 'all') query = query.eq('status', f.status)
  if (f.provider !== 'all') query = query.eq('provider', f.provider)
  if (f.method === 'other') query = query.not('method', 'in', '(upi,card,netbanking,wallet,cash)')
  else if (f.method !== 'all') query = query.eq('method', f.method)
  if (f.from) query = query.gte('created_at', istDayRange(f.from).start.toISOString())
  if (f.to) query = query.lt('created_at', istDayRange(f.to).end.toISOString())
  const ids = await searchIds(db, f.q)
  if (ids?.providerId) {
    const v = ids.providerId
    query = query.or(`razorpay_payment_id.eq.${v},razorpay_order_id.eq.${v},razorpay_payment_link_id.eq.${v}`)
  } else if (ids?.appointmentIds) {
    query = query.in('appointment_id', ids.appointmentIds)
  } else if (ids?.patientIds) {
    query = query.in('patient_id', ids.patientIds.length ? ids.patientIds : ['00000000-0000-0000-0000-000000000000'])
  }
  const { data, count, error } = await query
  if (error) throw new Error(`payments: ${error.message}`)
  return { rows: data ?? [], count: count ?? 0 }
}
export type PaymentListRow = Awaited<ReturnType<typeof listPayments>>['rows'][number]

// ----------------------------------------------------------------------------- daily totals

export { aggregateDaily, csvResponse, METHODS, methodBucket, toCsv, type DayTotals } from './reports'

export function defaultRange(days = 14): { from: ISODate; to: ISODate } {
  const to = istToday()
  return { from: addDays(to, -(days - 1)), to }
}

export async function dailyTotals(from: ISODate, to: ISODate): Promise<DayTotals[]> {
  const db = await sessionDb()
  const start = istDayRange(from).start.toISOString()
  const end = istDayRange(to).end.toISOString()
  // Page through results: PostgREST caps each response at 1000 rows.
  const pays: { paid_at: string | null; amount_paise: number; method: string | null }[] = []
  for (let page = 0; page < 100; page++) {
    const { data, error } = await db
      .from('payments')
      .select('paid_at, amount_paise, method')
      .in('status', ['captured', 'partially_refunded', 'refunded'])
      .gte('paid_at', start)
      .lt('paid_at', end)
      .order('paid_at')
      .range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(`payments: ${error.message}`)
    pays.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }
  const refunds: { created_at: string; amount_paise: number }[] = []
  for (let page = 0; page < 100; page++) {
    const { data, error } = await db
      .from('refunds')
      .select('created_at, amount_paise')
      .neq('status', 'failed')
      .gte('created_at', start)
      .lt('created_at', end)
      .order('created_at')
      .range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(`refunds: ${error.message}`)
    refunds.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }
  return aggregateDaily(from, to, pays, refunds)
}
