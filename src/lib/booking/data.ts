import 'server-only'
import { and, asc, eq, gt, inArray, isNull, lt, or } from 'drizzle-orm'
import { db, appointments, availability_rules, doctors, services, time_off } from '@/lib/db'
import type { Row } from '@/lib/db/types'
import { iso } from '@/lib/db/time'
import { freeBusy } from '@/lib/calendar/google'
import { addDays, istDayRange, istToday, type ISODate } from '@/lib/time'
import { generateSlots, type BusyRange, type DayAvailability } from './slots'

/**
 * Request-time booking data. Deliberately NOT cached: availability must reflect the latest
 * bookings, holds, holidays and the doctor's calendar. Reads the database directly and returns
 * only what the booking UI needs.
 */

export type DoctorRow = Row<'doctors'>
export type ServiceRow = Row<'services'>
export type AppointmentRow = Row<'appointments'>
export type PatientRow = Row<'patients'>
export type RuleRow = Row<'availability_rules'>
export type TimeOffRow = Row<'time_off'>

/** The bookable doctor: a specific one, or the first active doctor by sort order. */
export async function getActiveDoctor(doctorId?: string | null): Promise<DoctorRow | null> {
  return (
    db
      .select()
      .from(doctors)
      .where(and(eq(doctors.active, true), doctorId ? eq(doctors.id, doctorId) : undefined))
      .orderBy(asc(doctors.sort))
      .limit(1)
      .get() ?? null
  )
}

/** Active service by slug. Public callers only see services shown online. */
export async function getBookableService(slug: string, opts: { includeHidden?: boolean } = {}): Promise<ServiceRow | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null
  return (
    db
      .select()
      .from(services)
      .where(and(eq(services.slug, slug), eq(services.active, true), opts.includeHidden ? undefined : eq(services.show_online, true)))
      .get() ?? null
  )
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

  const rules = db
    .select({
      weekday: availability_rules.weekday,
      start_time: availability_rules.start_time,
      end_time: availability_rules.end_time,
      slot_minutes: availability_rules.slot_minutes,
      active: availability_rules.active,
    })
    .from(availability_rules)
    .where(eq(availability_rules.doctor_id, doctor.id))
    .all()
  const timeOff = db
    .select({ starts_at: time_off.starts_at, ends_at: time_off.ends_at, doctor_id: time_off.doctor_id, reason: time_off.reason })
    .from(time_off)
    .where(and(or(isNull(time_off.doctor_id), eq(time_off.doctor_id, doctor.id)), lt(time_off.starts_at, iso(to)), gt(time_off.ends_at, iso(from))))
    .all()
  const appts = db
    .select({
      id: appointments.id,
      start_at: appointments.start_at,
      end_at: appointments.end_at,
      block_end: appointments.block_end,
      status: appointments.status,
      hold_expires_at: appointments.hold_expires_at,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.doctor_id, doctor.id),
        inArray(appointments.status, ['held', 'confirmed']),
        lt(appointments.start_at, iso(to)),
        gt(appointments.block_end, iso(from)),
      ),
    )
    .all()
  const external = await freeBusy(doctor.google_calendar_id, from, to)

  const excluded = appts.find((a) => a.id === opts.excludeAppointmentId)
  const busy: BusyRange[] = appts
    .filter((a) => a.id !== opts.excludeAppointmentId)
    // Expired holds no longer block (bookAppointment releases them on the next booking).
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
    rules,
    timeOff,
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
