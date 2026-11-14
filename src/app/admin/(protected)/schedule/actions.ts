'use server'
import { redirect, forbidden } from 'next/navigation'
import { updateTag } from 'next/cache'
import { z } from 'zod'
import { requireRole, type StaffUser } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'
import { addDays, hhmmToMinutes, isISODate, istToUtc } from '@/lib/time'
import { cancelAppointment } from '@/lib/booking/lifecycle'

const UUID = /^[0-9a-f-]{36}$/i
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** Doctors may edit only their own schedule; owners any. */
function assertDoctorScope(user: StaffUser, doctorId: string) {
  if (!UUID.test(doctorId)) forbidden()
  if (user.role === 'doctor' && user.doctorId !== doctorId) forbidden()
}

type RuleInput = { id: string | null; weekday: number; start: string; end: string; slot: number; active: boolean }

/** Replace the weekly sessions of one doctor with the submitted rows (diffed: update, insert, delete). */
export async function saveWeek(doctorId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('scheduleEdit')
  assertDoctorScope(user, doctorId)

  const rows: RuleInput[] = []
  for (const key of fd.keys()) {
    const m = /^r(\d+)_weekday$/.exec(key)
    if (!m) continue
    const n = m[1]
    const id = str(fd, `r${n}_id`)
    rows.push({
      id: UUID.test(id) ? id : null,
      weekday: Number(str(fd, `r${n}_weekday`)),
      start: str(fd, `r${n}_start`),
      end: str(fd, `r${n}_end`),
      slot: Number(str(fd, `r${n}_slot`)),
      active: fd.get(`r${n}_active`) === 'on',
    })
  }
  const fieldErrors: Record<string, string> = {}
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  for (const r of rows) {
    if (!(r.weekday >= 0 && r.weekday <= 6) || !HHMM.test(r.start) || !HHMM.test(r.end)) return failure('Every session needs a start and end time.')
    if (hhmmToMinutes(r.end) <= hhmmToMinutes(r.start)) fieldErrors[`d${r.weekday}`] = `${names[r.weekday]}: a session ends before it starts.`
    if (!(r.slot >= 5 && r.slot <= 240)) fieldErrors[`d${r.weekday}`] = `${names[r.weekday]}: slot length must be 5–240 minutes.`
  }
  for (let wd = 0; wd < 7; wd++) {
    const day = rows.filter((r) => r.weekday === wd && r.active).sort((a, b) => a.start.localeCompare(b.start))
    for (let i = 1; i < day.length; i++) {
      if (hhmmToMinutes(day[i].start) < hhmmToMinutes(day[i - 1].end)) fieldErrors[`d${wd}`] = `${names[wd]}: sessions overlap.`
    }
  }
  if (Object.keys(fieldErrors).length) return failure(Object.values(fieldErrors)[0], fieldErrors)

  const db = serviceDb()
  const { data: existing } = await db.from('availability_rules').select('id, weekday, start_time, end_time, slot_minutes, active').eq('doctor_id', doctorId)
  const keep = new Set(rows.map((r) => r.id).filter(Boolean) as string[])
  const remove = (existing ?? []).filter((e) => !keep.has(e.id)).map((e) => e.id)
  if (remove.length) {
    const { error } = await db.from('availability_rules').delete().in('id', remove)
    if (error) return failure(error.message)
  }
  for (const r of rows) {
    const values = { doctor_id: doctorId, weekday: r.weekday, start_time: r.start, end_time: r.end, slot_minutes: r.slot, active: r.active }
    const res = r.id && (existing ?? []).some((e) => e.id === r.id) ? await db.from('availability_rules').update(values).eq('id', r.id) : await db.from('availability_rules').insert(values)
    if (res.error) return failure(res.error.message)
  }
  await audit(user, 'schedule.weekly_hours', 'doctor', doctorId, {
    before: existing,
    after: rows.map((r) => ({ weekday: r.weekday, start_time: r.start, end_time: r.end, slot_minutes: r.slot, active: r.active })),
  })
  updateTag(TAGS.doctors)
  return success('Weekly hours saved. New bookings use them immediately.')
}

const settingsSchema = z.object({
  buffer_min: z.coerce.number().int().min(0, '0 or more').max(120),
  lead_time_min: z.coerce.number().int().min(0).max(10080),
  horizon_days: z.coerce.number().int().min(1, '1–180').max(180, '1–180'),
  daily_cap: z.union([z.literal(''), z.coerce.number().int().min(1, '1 or more').max(200)]),
  google_calendar_id: z.union([z.literal(''), z.string().max(200).regex(/^[^\s<>"]+$/, 'Looks invalid')]),
})

export async function saveDoctorBooking(doctorId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('scheduleEdit')
  assertDoctorScope(user, doctorId)
  const parsed = settingsSchema.safeParse({
    buffer_min: str(fd, 'buffer_min'),
    lead_time_min: str(fd, 'lead_time_min'),
    horizon_days: str(fd, 'horizon_days'),
    daily_cap: str(fd, 'daily_cap'),
    google_calendar_id: str(fd, 'google_calendar_id'),
  })
  if (!parsed.success) {
    const fe: Record<string, string> = {}
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message
    return failure('Please correct the highlighted fields.', fe)
  }
  const v = parsed.data
  const after = {
    buffer_min: v.buffer_min,
    lead_time_min: v.lead_time_min,
    horizon_days: v.horizon_days,
    daily_cap: v.daily_cap === '' ? null : v.daily_cap,
    google_calendar_id: v.google_calendar_id || null,
  }
  const db = serviceDb()
  const { data: before } = await db.from('doctors').select('buffer_min, lead_time_min, horizon_days, daily_cap, google_calendar_id').eq('id', doctorId).maybeSingle()
  const { error } = await db.from('doctors').update(after).eq('id', doctorId)
  if (error) return failure(error.message)
  await audit(user, 'schedule.booking_settings', 'doctor', doctorId, { before, after })
  updateTag(TAGS.doctors)
  return success('Booking settings saved.')
}

/** Add a holiday (clinic-wide) or leave (one doctor): full day, date range or part of a day. */
export async function addTimeOff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('scheduleEdit')
  const scope = str(fd, 'scope')
  const doctorId = str(fd, 'doctor_id')
  if (scope === 'clinic' && user.role !== 'owner') return failure('Only the owner can close the whole clinic.')
  if (scope !== 'clinic') assertDoctorScope(user, doctorId)
  const kind = str(fd, 'kind')
  const from = str(fd, 'from')
  const to = str(fd, 'to') || from
  const reason = str(fd, 'reason').slice(0, 200) || null
  if (!isISODate(from)) return failure('Pick a date.', { from: 'Required' })
  let starts: Date
  let ends: Date
  if (kind === 'part') {
    const s = str(fd, 'start_time')
    const e = str(fd, 'end_time')
    if (!HHMM.test(s) || !HHMM.test(e) || hhmmToMinutes(e) <= hhmmToMinutes(s)) return failure('Enter a start and end time (end after start).', { start_time: 'Check times' })
    starts = istToUtc(from, s)
    ends = istToUtc(from, e)
  } else {
    if (!isISODate(to) || to < from) return failure('The end date must be on or after the start date.', { to: 'Check date' })
    starts = istToUtc(from, '00:00')
    ends = istToUtc(addDays(kind === 'range' ? to : from, 1), '00:00')
  }
  const row = { doctor_id: scope === 'clinic' ? null : doctorId, starts_at: starts.toISOString(), ends_at: ends.toISOString(), reason, created_by: user.id }
  const { data, error } = await serviceDb().from('time_off').insert(row).select('id').single()
  if (error) return failure(error.message)
  await audit(user, 'schedule.time_off_add', 'time_off', data.id, { after: row })
  updateTag(TAGS.doctors)
  redirect(`/admin/schedule?tab=holidays&conflicts=${data.id}${doctorId ? `&doctor=${doctorId}` : ''}`)
}

export async function deleteTimeOff(id: string): Promise<void> {
  const user = await requireRole('scheduleEdit')
  if (!UUID.test(id)) forbidden()
  const db = serviceDb()
  const { data: row } = await db.from('time_off').select('*').eq('id', id).maybeSingle()
  if (!row) redirect('/admin/schedule?tab=holidays')
  if (row.doctor_id == null ? user.role !== 'owner' : user.role === 'doctor' && user.doctorId !== row.doctor_id) forbidden()
  await db.from('time_off').delete().eq('id', id)
  await audit(user, 'schedule.time_off_delete', 'time_off', id, { before: row })
  updateTag(TAGS.doctors)
  redirect('/admin/schedule?tab=holidays')
}

/** Cancel the selected bookings that fall in new leave, with a full refund and a WhatsApp notice. */
export async function cancelConflicts(timeOffId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('scheduleEdit')
  await requireRole('appointments')
  const ids = fd.getAll('appointment').map(String).filter((v) => UUID.test(v))
  if (!ids.length) return failure('Select at least one booking.')
  const { data: off } = await serviceDb().from('time_off').select('reason, doctor_id').eq('id', timeOffId).maybeSingle()
  if (!off) return failure('That holiday no longer exists.')
  const reason = `Clinic unavailable${off.reason ? `: ${off.reason}` : ''}`
  let done = 0
  let refunded = 0
  for (const id of ids) {
    const { data: a } = await serviceDb().from('appointments').select('doctor_id').eq('id', id).maybeSingle()
    if (!a || (user.role === 'doctor' && a.doctor_id !== user.doctorId)) continue
    const res = await cancelAppointment(id, 'staff', reason, { id: user.id, email: user.email }, { refundPercent: 100, notify: true })
    if (res.ok) {
      done++
      refunded += res.refundedPaise
    }
  }
  return success(`${done} booking(s) cancelled and patients notified${refunded ? `; ₹${(refunded / 100).toFixed(2)} refunded in full` : ''}.`)
}
