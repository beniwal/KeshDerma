import type { Metadata } from 'next'
import { forbidden } from 'next/navigation'
import { asc, eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, appointments, patients, services } from '@/lib/db'
import { PageHeader, Card, Input, Select, Field } from '@/components/admin/ui'
import { formatHHMM, formatISODate, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { normalizePhone } from '@/lib/phone'
import { istToday, isISODate } from '@/lib/time'
import { getActiveDoctor } from '@/lib/booking/data'
import { loadAvailability } from '@/lib/booking/data'
import { dayPartOf, visibleSlots } from '@/lib/booking/slots'
import { WalkInForm } from '@/components/booking/admin/WalkInForm'
import { AutoSubmitSelect } from '@/components/booking/admin/forms'
import { createWalkIn } from '../actions'

export const metadata: Metadata = { title: 'New booking' }
export const instant = false

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')
const PART = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' } as const

/**
 * Walk-in / phone booking. Step 1 is a GET form (phone lookup, service, date) so it works on a
 * slow front-desk connection; step 2 posts the booking. Accepts ?phone=&name=&enquiry= from the
 * dashboard and enquiries.
 */
export default async function NewAppointmentPage({ searchParams }: PageProps<'/admin/appointments/new'>) {
  const user = await requireRole('appointments')
  if (user.role === 'doctor') forbidden()
  const sp = await searchParams
  const list = await db
    .select({
      id: services.id,
      slug: services.slug,
      name: services.name,
      duration_min: services.duration_min,
      fee_paise: services.fee_paise,
      modes: services.modes,
      active: services.active,
    })
    .from(services)
    .where(eq(services.active, true))
    .orderBy(asc(services.sort))
  const service = list.find((s) => s.slug === one(sp.service)) ?? list[0]
  const mode = service && (service.modes as string[]).includes(one(sp.mode)) ? one(sp.mode) : (service?.modes[0] ?? 'in_clinic')
  const today = istToday()
  const date = isISODate(one(sp.date)) && one(sp.date) >= today ? one(sp.date) : today
  const phoneRaw = one(sp.phone)
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null
  const enquiry = /^[0-9a-f-]{36}$/i.test(one(sp.enquiry)) ? one(sp.enquiry) : ''

  const patient = phone
    ? ((
        await db
          .select({
          id: patients.id,
          name: patients.name,
          email: patients.email,
          locale: patients.locale,
          visits: db.$count(appointments, eq(appointments.patient_id, patients.id)),
        })
        .from(patients)
        .where(eq(patients.phone, phone))
      )[0] ?? null)
    : null
  const doctor = await getActiveDoctor()

  const days = service && doctor ? await loadAvailability(doctor, service, date, 1, { staff: true }) : []
  const slots = (days[0] ? visibleSlots(days[0].slots).filter((s) => s.available) : []).map((s) => ({
    start: s.start,
    label: formatHHMM(s.label),
    part: PART[dayPartOf(s.label)],
  }))

  return (
    <>
      <PageHeader back={{ href: '/admin/appointments', label: 'Appointments' }} title="New walk-in or phone booking" description="Times follow the doctor's schedule, buffers and leave. Payment is collected later, by payment link." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card title="1 · Patient, service and date">
          <form className="space-y-4">
            {enquiry && <input type="hidden" name="enquiry" value={enquiry} />}
            {one(sp.name) && <input type="hidden" name="name" value={one(sp.name)} />}
            <Field label="Find patient by mobile" name="phone" hint={phone ? undefined : 'Enter a number and press Look up'}>
              <div className="flex gap-2">
                <Input name="phone" type="tel" inputMode="tel" defaultValue={phoneRaw} placeholder="98765 43210" />
                <button className="h-11 shrink-0 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">Look up</button>
              </div>
            </Field>
            {phone && (
              <p className={`rounded-xl px-3 py-2 text-sm ${patient ? 'bg-green-50 text-green-900' : 'bg-cream text-muted'}`}>
                {patient
                  ? `Existing patient: ${patient.name} · ${formatPhone(phone)} · ${patient.visits} visit(s)`
                  : `New patient (${formatPhone(phone)}). Enter their name below.`}
              </p>
            )}
            {phoneRaw && !phone && <p className="text-sm text-danger">That doesn&apos;t look like a valid mobile number.</p>}
            <Field label="Service" name="service">
              <AutoSubmitSelect name="service" id="service" defaultValue={service?.slug} className="h-11 w-full rounded-xl border border-line-strong bg-white px-3.5 text-[0.95rem]">
                {list.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {tx(s.name, 'en')} · {s.duration_min} min
                  </option>
                ))}
              </AutoSubmitSelect>
            </Field>
            {service && service.modes.length > 1 && (
              <Field label="Mode" name="mode">
                <Select name="mode" defaultValue={mode}>
                  <option value="in_clinic">In clinic</option>
                  <option value="video">Video</option>
                </Select>
              </Field>
            )}
            <Field label="Date" name="date">
              <Input type="date" name="date" min={today} defaultValue={date} />
            </Field>
            <button className="h-10 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">Show free times</button>
          </form>
        </Card>

        <Card title={`2 · ${formatISODate(date, 'weekdayDate')}${doctor ? ` · ${tx(doctor.name, 'en')}` : ''}`}>
          {service ? (
            <WalkInForm
              key={`${service.slug}-${date}-${phone ?? ''}`}
              action={createWalkIn}
              service={service.slug}
              mode={mode}
              slots={slots}
              enquiry={enquiry}
              defaults={{
                phone: phone ?? phoneRaw,
                name: patient?.name ?? one(sp.name),
                email: patient?.email ?? '',
                locale: patient?.locale === 'hi' ? 'hi' : 'en',
                source: one(sp.source) === 'phone' || enquiry ? 'phone' : 'walk_in',
              }}
            />
          ) : (
            <p className="text-sm text-muted">Add a service first (Services & fees).</p>
          )}
        </Card>
      </div>
    </>
  )
}
