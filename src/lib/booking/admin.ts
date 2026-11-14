import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, lt, or, type SQL } from 'drizzle-orm'
import { db, appointments, patients, services } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { contains } from '@/lib/db/sql'
import { doctorScope, type StaffUser } from '@/lib/auth/staff'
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
 * Appointments the signed-in staff member may see: doctors only ever see their own
 * (doctorScope), everyone else sees all.
 */
export async function queryAppointments(
  user: Pick<StaffUser, 'role' | 'doctorId'>,
  f: AppointmentFilters,
  opts: { pageSize?: number; range?: { from: Date; to: Date }; all?: boolean } = {},
) {
  const pageSize = opts.pageSize ?? 30
  const now = iso()
  const where: (SQL | undefined)[] = []
  let order = asc(appointments.start_at)

  if (opts.range) {
    where.push(gte(appointments.start_at, iso(opts.range.from)), lt(appointments.start_at, iso(opts.range.to)))
  } else if (f.date) {
    const { start, end } = istDayRange(f.date)
    where.push(gte(appointments.start_at, iso(start)), lt(appointments.start_at, iso(end)))
  } else if (f.tab === 'today') {
    const { start, end } = istDayRange(istToday())
    where.push(gte(appointments.start_at, iso(start)), lt(appointments.start_at, iso(end)))
  } else if (f.tab === 'upcoming') {
    where.push(gte(appointments.start_at, now))
    if (!f.status) where.push(inArray(appointments.status, ['held', 'confirmed']))
  } else if (f.tab === 'past') {
    where.push(lt(appointments.start_at, now))
    order = desc(appointments.start_at)
  } else {
    order = desc(appointments.start_at)
  }
  const scope = doctorScope(user)
  if (scope) where.push(eq(appointments.doctor_id, scope.doctorId))
  if (f.status) where.push(eq(appointments.status, f.status as (typeof STATUSES)[number]))
  if (f.service) where.push(eq(appointments.service_id, f.service))
  if (f.payment) where.push(eq(appointments.payment_mode, f.payment))
  if (f.source) where.push(eq(appointments.source, f.source))
  if (f.doctor) where.push(eq(appointments.doctor_id, f.doctor))
  if (f.q) {
    const ref = f.q.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (/^[A-F0-9]{8}$/.test(ref)) where.push(eq(appointments.ref, ref))
    else {
      const digits = f.q.replace(/\D/g, '')
      where.push(digits.length >= 4 ? or(contains(patients.name, f.q), contains(patients.phone, digits)) : contains(patients.name, f.q))
    }
  }
  const filter = and(...where)
  const paged = !opts.all && !opts.range

  const rows: AdminApptRow[] = db
    .select({
      id: appointments.id,
      ref: appointments.ref,
      start_at: appointments.start_at,
      end_at: appointments.end_at,
      status: appointments.status,
      mode: appointments.mode,
      source: appointments.source,
      payment_mode: appointments.payment_mode,
      fee_paise: appointments.fee_paise,
      arrived_at: appointments.arrived_at,
      hold_expires_at: appointments.hold_expires_at,
      doctor_id: appointments.doctor_id,
      created_at: appointments.created_at,
      concern: appointments.concern,
      patient: { id: patients.id, name: patients.name, phone: patients.phone },
      service: { id: services.id, name: services.name, slug: services.slug },
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patient_id))
    .leftJoin(services, eq(services.id, appointments.service_id))
    .where(filter)
    .orderBy(order)
    .limit(paged ? pageSize : 2000)
    .offset(paged ? (f.page - 1) * pageSize : 0)
    .all()
  const total = db
    .select({ n: count() })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patient_id))
    .where(filter)
    .get()
  return { rows, count: total?.n ?? 0, pageSize }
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
