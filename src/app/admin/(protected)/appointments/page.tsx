import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus, Download, List, CalendarDays, CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, availability_rules, doctors as doctorsTable, services as servicesTable, time_off } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { PageHeader, Table, THead, TH, TR, TD, StatusChip, Chip, EmptyState, Tabs, Pagination, Input, Select } from '@/components/admin/ui'
import { formatDate, formatINR, formatISODate, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { addDays, istDayRange, istToday } from '@/lib/time'
import { cn } from '@/components/ui/cn'
import { CalendarGrid, type GridColumn } from '@/components/booking/admin/CalendarGrid'
import { filtersToQuery, parseFilters, queryAppointments, weekStart, SOURCE_LABELS, STATUS_LABELS, type AdminApptRow } from '@/lib/booking/admin'

export const metadata: Metadata = { title: 'Appointments' }
export const instant = false

const statusChip = (a: AdminApptRow) =>
  a.arrived_at && a.status === 'confirmed' ? <Chip tone="blue">Arrived</Chip> : <StatusChip status={a.status} label={STATUS_LABELS[a.status]} />

export default async function AppointmentsPage({ searchParams }: PageProps<'/admin/appointments'>) {
  const user = await requireRole('appointments')
  const f = parseFilters(await searchParams)
  const services = db
    .select({ id: servicesTable.id, name: servicesTable.name, slug: servicesTable.slug })
    .from(servicesTable)
    .orderBy(asc(servicesTable.sort))
    .all()
  const doctors = db
    .select({ id: doctorsTable.id, name: doctorsTable.name })
    .from(doctorsTable)
    .where(eq(doctorsTable.active, true))
    .orderBy(asc(doctorsTable.sort))
    .all()
  const today = istToday()
  const base = '/admin/appointments'
  const q = (o: Parameters<typeof filtersToQuery>[1] = {}) => `${base}${filtersToQuery(f, o)}`
  const canCreate = user.role !== 'doctor'

  const header = (
    <PageHeader
      title="Appointments"
      description="Online, walk-in and phone bookings. Doctors see only their own diary."
      actions={
        <>
          <a href={`${base}/export${filtersToQuery({ ...f, page: 1 })}`} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
            <Download className="size-4" aria-hidden /> CSV
          </a>
          {canCreate && (
            <Link href={`${base}/new`} className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
              <CalendarPlus className="size-4" aria-hidden /> New walk-in / phone
            </Link>
          )}
        </>
      }
    />
  )

  const viewToggle = (
    <div className="inline-flex rounded-full border border-line bg-white p-1 text-sm">
      {(
        [
          ['list', 'List', List],
          ['day', 'Day', CalendarDays],
          ['week', 'Week', CalendarRange],
        ] as const
      ).map(([v, label, Icon]) => (
        <Link
          key={v}
          href={q({ view: v, page: 1, date: v === 'list' ? f.date : (f.date ?? today) })}
          aria-current={f.view === v ? 'page' : undefined}
          className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium', f.view === v ? 'bg-green-800 text-white' : 'text-muted hover:text-ink')}
        >
          <Icon className="size-4" aria-hidden /> {label}
        </Link>
      ))}
    </div>
  )

  const filters = (
    <form className="mb-5 grid gap-2 rounded-2xl border border-line bg-white p-3 sm:grid-cols-3 lg:grid-cols-[1.4fr_repeat(5,1fr)_auto]" role="search">
      <input type="hidden" name="tab" value={f.tab} />
      <input type="hidden" name="view" value={f.view} />
      <Input name="q" defaultValue={f.q} placeholder="Name, phone or ref" aria-label="Search" className="h-10" />
      <Input type="date" name="date" defaultValue={f.date ?? ''} aria-label="Date" className="h-10" />
      <Select name="status" defaultValue={f.status ?? ''} aria-label="Status" className="h-10">
        <option value="">All statuses</option>
        {Object.entries(STATUS_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </Select>
      <Select name="service" defaultValue={f.service ?? ''} aria-label="Service" className="h-10">
        <option value="">All services</option>
        {services.map((s) => (
          <option key={s.id} value={s.id}>
            {tx(s.name, 'en')}
          </option>
        ))}
      </Select>
      <Select name="payment" defaultValue={f.payment ?? ''} aria-label="Payment" className="h-10">
        <option value="">Any payment</option>
        <option value="online">Prepaid online</option>
        <option value="at_clinic">Pay later</option>
      </Select>
      <Select name="source" defaultValue={f.source ?? ''} aria-label="Source" className="h-10">
        <option value="">Any source</option>
        {Object.entries(SOURCE_LABELS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </Select>
      <div className="flex gap-2">
        <button className="h-10 flex-1 rounded-xl bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">Apply</button>
        <Link href={`${base}?tab=${f.tab}${f.view !== 'list' ? `&view=${f.view}` : ''}`} className="inline-flex h-10 items-center rounded-xl border border-line-strong px-3 text-sm text-muted">
          Clear
        </Link>
      </div>
    </form>
  )

  // ------------------------------------------------------------------ calendar views
  if (f.view === 'day' || f.view === 'week') {
    const anchor = f.date ?? today
    const visibleDoctors = doctors.filter((d) => user.role !== 'doctor' || d.id === user.doctorId)
    const doctorId = f.doctor ?? (user.role === 'doctor' ? user.doctorId : null) ?? visibleDoctors[0]?.id ?? ''
    const days = f.view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i)) : [anchor]
    const range = { from: istDayRange(days[0]).start, to: istDayRange(days[days.length - 1]).end }
    const { rows } = await queryAppointments(user, { ...f, date: null, doctor: f.view === 'week' ? doctorId : f.doctor }, { range })
    const rules = db
      .select({
        doctor_id: availability_rules.doctor_id,
        weekday: availability_rules.weekday,
        start_time: availability_rules.start_time,
        end_time: availability_rules.end_time,
        active: availability_rules.active,
      })
      .from(availability_rules)
      .all()
    const off = db
      .select({ doctor_id: time_off.doctor_id, starts_at: time_off.starts_at, ends_at: time_off.ends_at, reason: time_off.reason })
      .from(time_off)
      .where(and(lt(time_off.starts_at, iso(range.to)), gt(time_off.ends_at, iso(range.from))))
      .all()
    const columns: GridColumn[] =
      f.view === 'week'
        ? days.map((d) => ({ key: d, label: formatISODate(d, 'dayMonth'), sub: new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)), date: d, doctorId, today: d === today }))
        : visibleDoctors.map((doc) => ({ key: doc.id, label: tx(doc.name, 'en'), sub: formatISODate(anchor, 'dayMonth'), date: anchor, doctorId: doc.id, today: anchor === today }))
    const step = f.view === 'week' ? 7 : 1
    const live = rows.filter((r) => r.status !== 'cancelled' && r.status !== 'expired')
    return (
      <>
        {header}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {viewToggle}
          <div className="flex items-center gap-2">
            <Link href={q({ date: addDays(anchor, -step) })} aria-label="Previous" className="flex size-10 items-center justify-center rounded-full border border-line-strong bg-white hover:border-green-700">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <Link href={q({ date: today })} className="inline-flex h-10 items-center rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
              Today
            </Link>
            <Link href={q({ date: addDays(anchor, step) })} aria-label="Next" className="flex size-10 items-center justify-center rounded-full border border-line-strong bg-white hover:border-green-700">
              <ChevronRight className="size-4" aria-hidden />
            </Link>
            <span className="ml-1 text-sm font-semibold text-ink">
              {f.view === 'week' ? `${formatISODate(days[0], 'dayMonth')} – ${formatISODate(days[6], 'date')}` : formatISODate(anchor, 'weekdayDate')}
            </span>
          </div>
          {f.view === 'week' && visibleDoctors.length > 1 && (
            <form className="flex items-center gap-2">
              <input type="hidden" name="view" value="week" />
              <input type="hidden" name="date" value={anchor} />
              <Select name="doctor" defaultValue={doctorId} className="h-10" aria-label="Doctor">
                {visibleDoctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {tx(d.name, 'en')}
                  </option>
                ))}
              </Select>
              <button className="h-10 rounded-xl border border-line-strong px-3 text-sm">Show</button>
            </form>
          )}
        </div>
        <p className="mb-3 text-sm text-muted">
          {live.length} live booking(s) · <span className="inline-block size-2.5 rounded-sm bg-green-50 align-middle ring-1 ring-green-200" /> working hours ·{' '}
          <span className="inline-block size-2.5 rounded-sm bg-cream align-middle ring-1 ring-line-strong" /> time off
        </p>
        <CalendarGrid columns={columns} appointments={rows.filter((r) => r.status !== 'expired')} rules={rules} timeOff={off} />
      </>
    )
  }

  // ------------------------------------------------------------------ list view
  const { rows, count, pageSize } = await queryAppointments(user, f)
  const tabs = (['today', 'upcoming', 'past', 'all'] as const).map((t) => ({
    key: t,
    label: t === 'today' ? 'Today' : t[0].toUpperCase() + t.slice(1),
    href: `${base}${filtersToQuery({ ...f, tab: t, page: 1, date: null })}`,
  }))

  return (
    <>
      {header}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">{viewToggle}</div>
      <Tabs items={tabs} active={f.date ? '' : f.tab} />
      {filters}
      {f.date && <p className="-mt-2 mb-3 text-sm text-muted">Showing {formatISODate(f.date, 'weekdayDate')}.</p>}
      {rows.length === 0 ? (
        <EmptyState
          title="No appointments match"
          description={f.tab === 'today' ? 'Nothing booked for today yet. New online bookings and walk-ins appear here.' : 'Try another tab or clear the filters.'}
        />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((a) => (
              <li key={a.id}>
                <Link href={`${base}/${a.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
                  <span className="w-16 shrink-0">
                    <span className="block text-sm font-semibold text-green-900 tabular-nums">{formatDate(a.start_at, 'time')}</span>
                    <span className="block text-xs text-muted">{formatDate(a.start_at, 'dayMonth')}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.patient.name}</span>
                    <span className="block truncate text-xs text-muted">
                      <span className="font-mono">{a.ref}</span> · {tx(a.service?.name as never, 'en')} · {a.mode === 'video' ? 'Video' : 'In clinic'}
                    </span>
                  </span>
                  {statusChip(a)}
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Table>
              <THead>
                <tr>
                  <TH>When</TH>
                  <TH>Ref</TH>
                  <TH>Patient</TH>
                  <TH>Service</TH>
                  <TH>Payment</TH>
                  <TH>Source</TH>
                  <TH>Status</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((a) => (
                  <TR key={a.id}>
                    <TD className="whitespace-nowrap">
                      <Link href={`${base}/${a.id}`} className="font-semibold text-green-900 hover:underline">
                        {formatDate(a.start_at, 'time')}
                      </Link>
                      <div className="text-xs text-muted">{formatDate(a.start_at, 'date')}</div>
                    </TD>
                    <TD className="whitespace-nowrap font-mono text-sm">{a.ref}</TD>
                    <TD>
                      <Link href={`${base}/${a.id}`} className="font-medium hover:underline">
                        {a.patient.name}
                      </Link>
                      <div className="text-xs text-muted">{formatPhone(a.patient.phone)}</div>
                    </TD>
                    <TD>
                      {tx(a.service?.name as never, 'en')}
                      <div className="text-xs text-muted">{a.mode === 'video' ? 'Video' : 'In clinic'}</div>
                    </TD>
                    <TD className="whitespace-nowrap">
                      {a.fee_paise > 0 ? formatINR(a.fee_paise) : 'Free'}
                      <div className="text-xs text-muted">{a.payment_mode === 'online' ? 'Prepaid online' : 'Pay later'}</div>
                    </TD>
                    <TD>{SOURCE_LABELS[a.source] ?? a.source}</TD>
                    <TD>{statusChip(a)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
          <Pagination page={f.page} pageSize={pageSize} total={count} hrefFor={(p) => q({ page: p })} />
        </>
      )}
    </>
  )
}
