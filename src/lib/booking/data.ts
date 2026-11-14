import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import type { Database } from '@/lib/supabase/database.types'
import { freeBusy } from '@/lib/calendar/google'
import { addDays, istDayRange, istToday, type ISODate } from '@/lib/time'
import { generateSlots, type BusyRange, type DayAvailability } from './slots'

/**
 * Request-time booking data. Deliberately NOT cached: availability must reflect the latest
 * bookings, holds, holidays and the doctor's calendar. Uses the service-role client and returns
 * only what the booking UI needs.
 */

export type DoctorRow = Database['public']['Tables']['doctors']['Row']
export type ServiceRow = Database['public']['Tables']['services']['Row']
export type AppointmentRow = Database['public']['Tables']['appointments']['Row']
export type PatientRow = Database['public']['Tables']['patients']['Row']
export type RuleRow = Database['public']['Tables']['availability_rules']['Row']
export type TimeOffRow = Database['public']['Tables']['time_off']['Row']

/** The bookable doctor: a specific one, or the first active doctor by sort order. */
export async function getActiveDoctor(doctorId?: string | null): Promise<DoctorRow | null> {
  let q = serviceDb().from('doctors').select('*').eq('active', true)
  if (doctorId) q = q.eq('id', doctorId)
  const { data, error } = await q.order('sort').limit(1).maybeSingle()
  if (error) throw new Error(`doctor: ${error.message}`)
  return data
}

/** Active service by slug. Public callers only see services shown online. */
export async function getBookableService(slug: string, opts: { includeHidden?: boolean } = {}): Promise<ServiceRow | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null
  let q = serviceDb().from('services').select('*').eq('slug', slug).eq('active', true)
  if (!opts.includeHidden) q = q.eq('show_online', true)
  const { data, error } = await q.maybeSingle()
  if (error) throw new Error(`service: ${error.message}`)
  return data
}

export type AvailabilityOptions = {
  now?: Date
  /** The appointment being rescheduled: it must not block its own new time. */
  excludeAppointmentId?: string | null
  /** Staff booking (walk-in / phone): starts up to 30 min ago, longer horizon, no daily cap. */
  staff?: boolean
}

/** Slots per IST day for one doctor and service. */
export async function loadAvailability(
  doctor: DoctorRow,
  service: Pick<ServiceRow, 'duration_min'>,
  fromDate: ISODate,
  days: number,
  opts: AvailabilityOptions = {},
): Promise<DayAvailability[]> {
  const now = opts.now ?? new Date()
  const from = istDayRange(fromDate).start
  const to = istDayRange(addDays(fromDate, Math.max(1, days) - 1)).end
  const db = serviceDb()

  const [rules, timeOff, appts, external] = await Promise.all([
    db.from('availability_rules').select('weekday, start_time, end_time, slot_minutes, active').eq('doctor_id', doctor.id),
    db
      .from('time_off')
      .select('starts_at, ends_at, doctor_id, reason')
      .or(`doctor_id.is.null,doctor_id.eq.${doctor.id}`)
      .lt('starts_at', to.toISOString())
      .gt('ends_at', from.toISOString()),
    db
      .from('appointments')
      .select('id, start_at, end_at, block_end, status, hold_expires_at')
      .eq('doctor_id', doctor.id)
      .in('status', ['held', 'confirmed'])
      .lt('start_at', to.toISOString())
      .gt('block_end', from.toISOString()),
    freeBusy(doctor.google_calendar_id, from, to),
  ])
  if (rules.error) throw new Error(`rules: ${rules.error.message}`)
  if (timeOff.error) throw new Error(`time_off: ${timeOff.error.message}`)
  if (appts.error) throw new Error(`appointments: ${appts.error.message}`)

  const excluded = (appts.data ?? []).find((a) => a.id === opts.excludeAppointmentId)
  const busy: BusyRange[] = (appts.data ?? [])
    .filter((a) => a.id !== opts.excludeAppointmentId)
    // Expired holds no longer block (book_appointment releases them on the next booking).
    .filter((a) => a.status === 'confirmed' || !a.hold_expires_at || Date.parse(a.hold_expires_at) > now.getTime())
    .map((a) => ({ start: a.start_at, end: a.block_end, source: 'appointment' as const }))
  for (const b of external) {
    // Our own calendar event for the booking being moved must not block it.
    if (excluded && Date.parse(b.start) === Date.parse(excluded.start_at) && Date.parse(b.end) === Date.parse(excluded.end_at)) continue
    busy.push({ start: b.start, end: b.end, source: 'calendar' })
  }

  return generateSlots({
    fromDate,
    days,
    rules: rules.data ?? [],
    timeOff: timeOff.data ?? [],
    busy,
    serviceDurationMin: service.duration_min,
    bufferMin: doctor.buffer_min,
    leadTimeMin: opts.staff ? -30 : doctor.lead_time_min,
    horizonDays: opts.staff ? Math.max(doctor.horizon_days, 180) : doctor.horizon_days,
    dailyCap: opts.staff ? null : doctor.daily_cap,
    now,
  })
}

export type Availability = { service: ServiceRow; doctor: DoctorRow; days: DayAvailability[]; today: ISODate }

/**
 * Availability for a service from `fromDate` (default: today in IST) for `days`
 * (default: the doctor's booking horizon).
 */
export async function getAvailability(
  serviceSlug: string,
  fromDate?: ISODate | null,
  days?: number | null,
  opts: AvailabilityOptions & { doctorId?: string | null; includeHidden?: boolean } = {},
): Promise<Availability | null> {
  const [service, doctor] = await Promise.all([
    getBookableService(serviceSlug, { includeHidden: opts.includeHidden }),
    getActiveDoctor(opts.doctorId),
  ])
  if (!service || !doctor) return null
  const today = istToday(opts.now ?? new Date())
  const start = fromDate ?? today
  const count = days ?? doctor.horizon_days
  const result = await loadAvailability(doctor, service, start, Math.min(Math.max(1, count), 190), opts)
  return { service, doctor, days: result, today }
}
