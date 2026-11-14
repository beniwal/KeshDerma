import 'server-only'
import { sessionDb } from '@/lib/supabase/clients'
import { addDays, istDayRange, istToday, isISODate, weekdayOf } from '@/lib/time'

/** Admin appointment list filters, parsed from the URL (shared by the list, calendar and CSV export). */
export type AppointmentFilters = {
  tab: 'today' | 'upcoming' | 'past' | 'all'
  view: 'list' | 'day' | 'week'
  date: string | null
  status: string | null
  service: string | null
  payment: 'online' | 'at_clinic' | null
  source: 'online' | 'walk_in' | 'phone' | 'admin' | null
  doctor: string | null
  q: string
  page: number
}

const STATUSES = ['held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired'] as const
const SOURCES = ['online', 'walk_in', 'phone', 'admin'] as const
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : Array.isArray(v) ? v[0] : undefined)

export function parseFilters(sp: Record<string, string | string[] | undefined>): AppointmentFilters {
  const tab = one(sp.tab)
  const view = one(sp.view)
  const date = one(sp.date)
  const status = one(sp.status)
  const payment = one(sp.payment)
  const source = one(sp.source)
  const service = one(sp.service)
  const doctor = one(sp.doctor)
  return {
    tab: tab === 'upcoming' || tab === 'past' || tab === 'all' ? tab : 'today',
    view: view === 'day' || view === 'week' ? view : 'list',
    date: date && isISODate(date) ? date : null,
    status: status && (STATUSES as readonly string[]).includes(status) ? status : null,
    service: service && /^[0-9a-f-]{36}$/i.test(service) ? service : null,
    payment: payment === 'online' || payment === 'at_clinic' ? payment : null,
    source: source && (SOURCES as readonly string[]).includes(source) ? (source as AppointmentFilters['source']) : null,
    doctor: doctor && /^[0-9a-f-]{36}$/i.test(doctor) ? doctor : null,
    q: (one(sp.q) ?? '').trim().slice(0, 80),
    page: Math.max(1, Number(one(sp.page)) || 1),
  }
}

export function filtersToQuery(f: AppointmentFilters, overrides: Partial<Record<keyof AppointmentFilters, string | number | null>> = {}): string {
  const p = new URLSearchParams()
  const merged = { ...f, ...overrides } as Record<string, unknown>
  for (const [k, v] of Object.entries(merged)) {
    if (v == null || v === '' || (k === 'page' && v === 1) || (k === 'tab' && v === 'today') || (k === 'view' && v === 'list')) continue
    p.set(k, String(v))
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Monday of the IST week containing `date`. */
export function weekStart(date: string): string {
  const wd = weekdayOf(date)
  return addDays(date, wd === 0 ? -6 : 1 - wd)
}

export const APPT_SELECT =
  'id, ref, start_at, end_at, status, mode, source, payment_mode, fee_paise, arrived_at, hold_expires_at, doctor_id, created_at, concern, patient:patients!inner(id, name, phone), service:services(id, name, slug)'

export type AdminApptRow = {
  id: string
  ref: string
  start_at: string
  end_at: string
  status: string
  mode: 'in_clinic' | 'video'
  source: string
  payment_mode: 'online' | 'at_clinic'
  fee_paise: number
  arrived_at: string | null
  hold_expires_at: string | null
  doctor_id: string
  created_at: string
  concern: string | null
  patient: { id: string; name: string; phone: string }
  service: { id: string; name: unknown; slug: string } | null
}

/**
 * Appointments for the signed-in staff member. Uses the session client so RLS applies:
 * doctors only ever see their own appointments.
 */
export async function queryAppointments(f: AppointmentFilters, opts: { pageSize?: number; range?: { from: Date; to: Date }; all?: boolean } = {}) {
  const db = await sessionDb()
  const pageSize = opts.pageSize ?? 30
  let q = db.from('appointments').select(APPT_SELECT, { count: 'exact' })
  const now = new Date().toISOString()

  if (opts.range) {
    q = q.gte('start_at', opts.range.from.toISOString()).lt('start_at', opts.range.to.toISOString()).order('start_at')
  } else if (f.date) {
    const { start, end } = istDayRange(f.date)
    q = q.gte('start_at', start.toISOString()).lt('start_at', end.toISOString()).order('start_at')
  } else if (f.tab === 'today') {
    const { start, end } = istDayRange(istToday())
    q = q.gte('start_at', start.toISOString()).lt('start_at', end.toISOString()).order('start_at')
  } else if (f.tab === 'upcoming') {
    q = q.gte('start_at', now).order('start_at')
    if (!f.status) q = q.in('status', ['held', 'confirmed'])
  } else if (f.tab === 'past') {
    q = q.lt('start_at', now).order('start_at', { ascending: false })
  } else {
    q = q.order('start_at', { ascending: false })
  }
  if (f.status) q = q.eq('status', f.status as (typeof STATUSES)[number])
  if (f.service) q = q.eq('service_id', f.service)
  if (f.payment) q = q.eq('payment_mode', f.payment)
  if (f.source) q = q.eq('source', f.source)
  if (f.doctor) q = q.eq('doctor_id', f.doctor)
  if (f.q) {
    const ref = f.q.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (/^[A-F0-9]{8}$/.test(ref)) q = q.eq('ref', ref)
    else {
      const name = f.q.replace(/[%,()*]/g, '')
      const digits = f.q.replace(/\D/g, '')
      q = q.or(digits.length >= 4 ? `name.ilike.%${name}%,phone.ilike.%${digits}%` : `name.ilike.%${name}%`, { referencedTable: 'patients' })
    }
  }
  if (!opts.all && !opts.range) q = q.range((f.page - 1) * pageSize, f.page * pageSize - 1)
  else q = q.limit(2000)
  const { data, count, error } = await q
  if (error) throw new Error(`appointments: ${error.message}`)
  return { rows: (data ?? []) as unknown as AdminApptRow[], count: count ?? 0, pageSize }
}

export const STATUS_LABELS: Record<string, string> = {
  held: 'Awaiting payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

export const SOURCE_LABELS: Record<string, string> = { online: 'Online', walk_in: 'Walk-in', phone: 'Phone', admin: 'Admin' }

/** ISO instant `days` ago (request-time helper for admin queries). */
export function daysAgoISO(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

/** Current time in ms (request-time helper). */
export function nowMs(): number {
  return Date.now()
}
