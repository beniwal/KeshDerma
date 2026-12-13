import type { Metadata } from 'next'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { and, asc, eq, gt, inArray, isNull, lt, or } from 'drizzle-orm'
import { requireRole, can, doctorScope } from '@/lib/auth/staff'
import { db, appointments, availability_rules, doctors as doctorsTable, patients, services as servicesTable, time_off } from '@/lib/db'
import { PageHeader, Card, Tabs, Field, Input, EmptyState, StatusChip, Chip } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { formatDate, formatHHMM, formatISODate, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { istToday, utcToIstParts } from '@/lib/time'
import { googleCalendarConfigured } from '@/lib/integration-settings'
import { loadAvailability, getActiveDoctor } from '@/lib/booking/data'
import { STATUS_LABELS, daysAgoISO } from '@/lib/booking/admin'
import { ActionForm, AutoSubmitSelect } from '@/components/booking/admin/forms'
import { TimeOffForm, WeekEditor } from '@/components/booking/admin/ScheduleForms'
import { addTimeOff, cancelConflicts, deleteTimeOff, saveDoctorBooking, saveWeek } from './actions'

export const metadata: Metadata = { title: 'Schedule & holidays' }
export const instant = false

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

function rangeLabel(starts: string, ends: string): string {
  const s = utcToIstParts(new Date(starts))
  const e = utcToIstParts(new Date(Date.parse(ends) - 1))
  const fullDays = s.time === '00:00' && utcToIstParts(new Date(ends)).time === '00:00'
  if (fullDays) return s.date === e.date ? formatISODate(s.date, 'weekdayDate') : `${formatISODate(s.date, 'dayMonth')} – ${formatISODate(e.date, 'date')}`
  return `${formatISODate(s.date, 'weekdayDate')}, ${formatHHMM(s.time)} – ${formatHHMM(utcToIstParts(new Date(ends)).time)}`
}

export default async function SchedulePage({ searchParams }: PageProps<'/admin/schedule'>) {
  const user = await requireRole('schedule')
  const sp = await searchParams
  const tab = one(sp.tab) === 'holidays' ? 'holidays' : 'hours'
  const doctorsAll = await db
    .select({
      id: doctorsTable.id,
      name: doctorsTable.name,
      buffer_min: doctorsTable.buffer_min,
      lead_time_min: doctorsTable.lead_time_min,
      horizon_days: doctorsTable.horizon_days,
      daily_cap: doctorsTable.daily_cap,
      google_calendar_id: doctorsTable.google_calendar_id,
    })
    .from(doctorsTable)
    .where(eq(doctorsTable.active, true))
    .orderBy(asc(doctorsTable.sort))
  const doctors = doctorsAll.filter((d) => user.role !== 'doctor' || d.id === user.doctorId)
  const doctor = doctors.find((d) => d.id === one(sp.doctor)) ?? doctors[0]
  const canEdit = can(user, 'scheduleEdit')
  const today = istToday()
  const qs = (extra: Record<string, string>) => `/admin/schedule?${new URLSearchParams({ ...(doctor ? { doctor: doctor.id } : {}), ...extra })}`

  const header = (
    <>
      <PageHeader
        title="Schedule & holidays"
        description={canEdit ? 'Weekly hours, booking rules and time off. Changes apply to online booking immediately.' : 'View only. The owner or doctor can change hours and holidays.'}
        actions={
          doctors.length > 1 ? (
            <form className="flex items-center gap-2">
              <input type="hidden" name="tab" value={tab} />
              <AutoSubmitSelect name="doctor" defaultValue={doctor?.id} className="h-10 rounded-xl border border-line-strong bg-white px-3 text-sm" aria-label="Doctor">
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {tx(d.name, 'en')}
                  </option>
                ))}
              </AutoSubmitSelect>
            </form>
          ) : undefined
        }
      />
      <Tabs
        active={tab}
        items={[
          { key: 'hours', label: 'Weekly hours', href: qs({}) },
          { key: 'holidays', label: 'Holidays & leave', href: qs({ tab: 'holidays' }) },
        ]}
      />
    </>
  )
  if (!doctor) return <>{header}<EmptyState title="No active doctor" /></>

  // ------------------------------------------------------------------ holidays tab
  if (tab === 'holidays') {
    const since = daysAgoISO(1)
    const offs = await db
      .select({ id: time_off.id, doctor_id: time_off.doctor_id, starts_at: time_off.starts_at, ends_at: time_off.ends_at, reason: time_off.reason, created_at: time_off.created_at })
      .from(time_off)
      .where(and(or(isNull(time_off.doctor_id), eq(time_off.doctor_id, doctor.id)), gt(time_off.ends_at, since)))
      .orderBy(asc(time_off.starts_at))
    // Bookings that fall in each time off. Doctors only ever see their own.
    const scope = doctorScope(user)
    const conflictsFor = async (o: { doctor_id: string | null; starts_at: string; ends_at: string }) =>
      await db
        .select({
          id: appointments.id,
          ref: appointments.ref,
          start_at: appointments.start_at,
          status: appointments.status,
          payment_mode: appointments.payment_mode,
          patient: { name: patients.name, phone: patients.phone },
        })
        .from(appointments)
        .leftJoin(patients, eq(patients.id, appointments.patient_id))
        .where(
          and(
            inArray(appointments.status, ['held', 'confirmed']),
            lt(appointments.start_at, o.ends_at),
            gt(appointments.end_at, o.starts_at),
            o.doctor_id ? eq(appointments.doctor_id, o.doctor_id) : undefined,
            scope ? eq(appointments.doctor_id, scope.doctorId) : undefined,
          ),
        )
        .orderBy(asc(appointments.start_at))
    const counts = await Promise.all(offs.map(conflictsFor))
    const focusId = one(sp.conflicts)
    const focusIdx = offs.findIndex((o) => o.id === focusId)
    const focus = focusIdx >= 0 ? { off: offs[focusIdx], rows: counts[focusIdx] } : null

    return (
      <>
        {header}
        {focus && focus.rows.length > 0 && (
          <Card title={`${focus.rows.length} booking(s) fall in ${focus.off.reason ?? 'this time off'}`} className="mb-6 border-gold-200">
            <p className="mb-3 text-sm text-muted">
              Online booking is already closed for this time. Existing bookings stay until you cancel them. Cancelling refunds online payments in full and sends each patient a WhatsApp message with a link to book again.
            </p>
            {canEdit && can(user, 'appointments') ? (
              <ActionForm action={cancelConflicts.bind(null, focus.off.id)} submit="Cancel selected & notify patients" variant="danger" pendingLabel="Cancelling…" confirm="Cancel the selected bookings and notify the patients?">
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {focus.rows.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <input type="checkbox" name="appointment" value={a.id} defaultChecked className="size-4 accent-green-700" aria-label={`Select ${a.ref}`} />
                      <Link href={`/admin/appointments/${a.id}`} className="flex-1 hover:underline">
                        <span className="font-semibold">{formatDate(a.start_at, 'dateTime')}</span> · {a.patient?.name} · {a.patient ? formatPhone(a.patient.phone) : ''}
                      </Link>
                      <StatusChip status={a.status} label={STATUS_LABELS[a.status]} />
                    </li>
                  ))}
                </ul>
              </ActionForm>
            ) : (
              <p className="text-sm">Ask the front desk to rebook or cancel these patients.</p>
            )}
          </Card>
        )}
        {focus && focus.rows.length === 0 && (
          <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
            Time off added. No existing bookings are affected.
          </p>
        )}
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Card title="Upcoming holidays & leave" padded={false}>
            {offs.length ? (
              <ul className="divide-y divide-line">
                {offs.map((o, i) => (
                  <li key={o.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">
                        {rangeLabel(o.starts_at, o.ends_at)}
                        <Chip tone={o.doctor_id ? 'blue' : 'gold'}>{o.doctor_id ? 'Doctor leave' : 'Clinic holiday'}</Chip>
                      </span>
                      <span className="text-xs text-muted">{o.reason ?? 'No reason given'}</span>
                    </span>
                    {counts[i].length > 0 && (
                      <Link href={qs({ tab: 'holidays', conflicts: o.id })} className="rounded-full bg-gold-50 px-2.5 py-1 text-xs font-semibold text-gold-800">
                        {counts[i].length} booking(s)
                      </Link>
                    )}
                    {canEdit && (o.doctor_id ? true : user.role === 'owner') && (
                      <form action={deleteTimeOff.bind(null, o.id)}>
                        <SubmitButton variant="light" className="h-9 px-3" pendingLabel="…" confirm="Remove this time off? Online booking reopens for it.">
                          <Trash2 className="size-4" aria-label="Remove" />
                        </SubmitButton>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-5">
                <EmptyState title="No upcoming time off" description="Add clinic holidays and the doctor's leave so patients can't book those times." />
              </div>
            )}
          </Card>
          {canEdit && (
            <Card title="Add time off">
              <TimeOffForm
                action={addTimeOff}
                doctors={doctors.map((d) => ({ id: d.id, name: tx(d.name, 'en') }))}
                defaultDoctor={doctor.id}
                allowClinic={user.role === 'owner'}
                today={today}
              />
            </Card>
          )}
        </div>
      </>
    )
  }

  // ------------------------------------------------------------------ weekly hours tab
  const rules = await db
    .select({
      id: availability_rules.id,
      weekday: availability_rules.weekday,
      start_time: availability_rules.start_time,
      end_time: availability_rules.end_time,
      slot_minutes: availability_rules.slot_minutes,
      active: availability_rules.active,
    })
    .from(availability_rules)
    .where(eq(availability_rules.doctor_id, doctor.id))
    .orderBy(asc(availability_rules.weekday), asc(availability_rules.start_time))
  const services = await db
    .select({ slug: servicesTable.slug, name: servicesTable.name, duration_min: servicesTable.duration_min })
    .from(servicesTable)
    .where(eq(servicesTable.active, true))
    .orderBy(asc(servicesTable.sort))
  const previewSlug = one(sp.preview) || services[0]?.slug || ''
  const previewService = services.find((s) => s.slug === previewSlug)
  const fullDoctor = await getActiveDoctor(doctor.id)
  const preview = previewService && fullDoctor ? await loadAvailability(fullDoctor, previewService, today, 7) : []
  const calendarSync = await googleCalendarConfigured()

  return (
    <>
      {header}
      <div className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-6">
          <Card title={`Weekly hours · ${tx(doctor.name, 'en')}`}>
            <WeekEditor
              key={doctor.id}
              action={saveWeek.bind(null, doctor.id)}
              readOnly={!canEdit}
              initial={rules.map((r) => ({ id: r.id, weekday: r.weekday, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), slot: r.slot_minutes, active: r.active }))}
            />
          </Card>
          <Card title="Booking rules">
            <ActionForm action={saveDoctorBooking.bind(null, doctor.id)} submit={canEdit ? 'Save booking rules' : undefined} pendingLabel="Saving…">
              <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
                <Field label="Buffer after each visit (min)" name="buffer_min" hint="Clean-up time; it blocks the next slot.">
                  <Input name="buffer_min" type="number" min={0} max={120} defaultValue={doctor.buffer_min} />
                </Field>
                <Field label="Minimum notice (min)" name="lead_time_min" hint="How soon before a slot patients can book online.">
                  <Input name="lead_time_min" type="number" min={0} max={10080} step={15} defaultValue={doctor.lead_time_min} />
                </Field>
                <Field label="Book up to (days ahead)" name="horizon_days">
                  <Input name="horizon_days" type="number" min={1} max={180} defaultValue={doctor.horizon_days} />
                </Field>
                <Field label="Daily limit (bookings)" name="daily_cap" hint="Leave empty for no limit.">
                  <Input name="daily_cap" type="number" min={1} max={200} defaultValue={doctor.daily_cap ?? ''} />
                </Field>
                <Field
                  label="Google Calendar ID"
                  name="google_calendar_id"
                  className="sm:col-span-2"
                  hint={
                    calendarSync
                      ? 'Share the calendar with the service account ("Make changes to events"). Busy times there block online slots, and bookings are added to it.'
                      : 'Calendar sync is off: the Google service account is not set up yet (Settings → Integrations → Google).'
                  }
                >
                  <Input name="google_calendar_id" defaultValue={doctor.google_calendar_id ?? ''} placeholder="e.g. clinic@group.calendar.google.com" />
                </Field>
              </fieldset>
            </ActionForm>
          </Card>
        </div>

        <Card
          title="Next 7 days online"
          actions={
            <form className="flex items-center gap-2">
              <input type="hidden" name="doctor" value={doctor.id} />
              <AutoSubmitSelect name="preview" defaultValue={previewSlug} className="h-9 max-w-[12rem] rounded-xl border border-line-strong bg-white px-2 text-xs" aria-label="Service">
                {services.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {tx(s.name, 'en')}
                  </option>
                ))}
              </AutoSubmitSelect>
            </form>
          }
        >
          <p className="mb-3 text-xs text-muted">What patients see now for {previewService ? `${tx(previewService.name, 'en')} (${previewService.duration_min} min)` : 'this service'}, after buffers, leave, bookings and notice.</p>
          <ul className="space-y-3">
            {preview.map((d) => {
              const open = d.slots.filter((s) => s.available)
              return (
                <li key={d.date} className="rounded-xl border border-line px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold">{formatISODate(d.date, 'weekdayDate')}</span>
                    <span className={open.length ? 'text-green-800' : 'text-muted'}>{open.length ? `${open.length} free` : (d.closed ?? 'closed').replace('_', ' ')}</span>
                  </div>
                  {open.length > 0 && (
                    <p className="mt-1.5 flex flex-wrap gap-1">
                      {open.map((s) => (
                        <span key={s.start} className="rounded-full bg-green-50 px-2 py-0.5 text-[0.7rem] font-medium text-green-900 tabular-nums">
                          {formatHHMM(s.label)}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </>
  )
}
