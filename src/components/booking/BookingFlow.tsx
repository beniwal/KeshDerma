import 'server-only'
import Link from 'next/link'
import { connection } from 'next/server'
import type { ReactNode } from 'react'
import { href as localeHref, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format, plural } from '@/i18n/translate'
import { env } from '@/lib/env'
import { formatHHMM, formatINR, formatISODate } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { waLink } from '@/lib/phone'
import { isISODate } from '@/lib/time'
import { getServices } from '@/lib/data/clinic'
import { getBookingSettings, getClinic } from '@/lib/settings'
import { getAvailability } from '@/lib/booking/data'
import { allowedPaymentModes } from '@/lib/booking/policy'
import { createBooking } from '@/app/[locale]/book/actions'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { CompactSummary, Notice, StepHeading, Stepper, SummaryCard, type SummaryRow } from './ui'
import { ServicePicker } from './ServicePicker'
import { DateStrip } from './DateStrip'
import { SlotGroups, dateChips, firstOpenDate } from './SlotPicker'
import { DetailsForm } from './DetailsForm'

type Search = Record<string, string | string[] | undefined>
type Q = { service?: string; mode?: string; date?: string; time?: string }

export function bookHref(locale: Locale, q: Q, anchor?: string): string {
  const p = new URLSearchParams()
  for (const k of ['service', 'mode', 'date', 'time'] as const) if (q[k]) p.set(k, q[k]!)
  const qs = p.toString()
  return `${localeHref(locale, '/book')}${qs ? `?${qs}` : ''}${anchor ? `#${anchor}` : ''}`
}

const one = (sp: Search, k: string) => {
  const v = sp[k]
  return typeof v === 'string' ? v : Array.isArray(v) ? v[0] : undefined
}

function Layout({ stepper, children, aside }: { stepper: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div id="flow" className="scroll-mt-24">
      {stepper}
      <div className={aside ? 'grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12' : ''}>
        <div className="min-w-0">{children}</div>
        {aside && (
          <div className="hidden lg:block">
            <div className="sticky top-28">{aside}</div>
          </div>
        )}
      </div>
    </div>
  )
}

/** The request-time part of /book: reads the URL state and renders the current step. */
export async function BookingFlow({ locale, searchParams }: { locale: Locale; searchParams: Promise<Search> }) {
  const sp = await searchParams
  const d = dictionaryFor(locale).booking
  const steps = [d.steps.service, d.steps.time, d.steps.details, d.steps.done]
  const stepper = (current: number) => <Stepper steps={steps} current={current} label={d.steps.label} stepOf={d.steps.stepOf} />
  const [services, clinic] = await Promise.all([getServices(), getClinic()])

  const servicePicker = (
    <>
      <StepHeading sub={d.service.lead}>{d.service.heading}</StepHeading>
      {services.length ? (
        <ServicePicker services={services} locale={locale} t={d.service} hrefFor={(slug, mode) => bookHref(locale, { service: slug, mode }, 'flow')} />
      ) : (
        <Notice tone="warn">{d.service.none}</Notice>
      )}
    </>
  )

  const service = services.find((s) => s.slug === one(sp, 'service'))
  const modeParam = one(sp, 'mode')
  const mode = service
    ? ((service.modes as string[]).includes(modeParam ?? '')
        ? (modeParam as 'in_clinic' | 'video')
        : service.modes.length === 1
          ? service.modes[0]
          : null)
    : null
  if (!service || !mode) return <Layout stepper={stepper(0)}>{servicePicker}</Layout>

  // Availability is request-time data: never prerendered or cached.
  await connection()
  const avail = await getAvailability(service.slug)
  if (!avail) {
    return (
      <Layout stepper={stepper(0)}>
        <div className="mb-6">
          <Notice tone="warn">{d.errors.serviceUnavailable}</Notice>
        </div>
        {servicePicker}
      </Layout>
    )
  }

  const serviceName = tx(service.name, locale)
  const fee = service.fee_paise > 0 ? formatINR(service.fee_paise, locale) : null
  const modeLabel = d.modes[mode]
  const serviceHref = bookHref(locale, {}, 'flow')
  const dateParam = one(sp, 'date')
  const selectedDate =
    dateParam && isISODate(dateParam) && avail.days.some((x) => x.date === dateParam) ? dateParam : firstOpenDate(avail.days)
  const day = avail.days.find((x) => x.date === selectedDate) ?? null
  const timeParam = one(sp, 'time')
  const slot = day && timeParam ? day.slots.find((s) => s.label === timeParam) : undefined
  const timeHref = bookHref(locale, { service: service.slug, mode, date: selectedDate ?? undefined }, 'flow')

  const baseRows: SummaryRow[] = [
    { icon: 'service', label: d.summary.service, value: `${serviceName} · ${format(d.service.minutes, { n: service.duration_min })}`, changeHref: serviceHref },
    { icon: mode === 'video' ? 'video' : 'mode', label: d.summary.mode, value: modeLabel },
  ]
  const tail: SummaryRow[] = [
    { icon: 'fee', label: d.summary.fee, value: fee ?? d.service.free },
    { icon: 'doctor', label: d.summary.doctor, value: tx(avail.doctor.name, locale) },
  ]
  const footer = mode === 'video' ? d.summary.videoNote : `${clinic.address.line1}, ${clinic.address.city}`

  // ----------------------------------------------------------------- step 3: details
  if (day && slot?.available) {
    const whenRows: SummaryRow[] = [
      { icon: 'date', label: d.summary.date, value: formatISODate(day.date, 'weekdayDate', locale), changeHref: timeHref },
      { icon: 'time', label: d.summary.time, value: formatHHMM(slot.label, locale), changeHref: timeHref },
    ]
    const settings = await getBookingSettings()
    return (
      <Layout
        stepper={stepper(2)}
        aside={<SummaryCard heading={d.summary.heading} rows={[...baseRows, ...whenRows, ...tail]} changeLabel={d.summary.change} footer={footer} />}
      >
        <div className="mb-5">
          <CompactSummary
            title={serviceName}
            detail={`${formatISODate(day.date, 'weekdayDate', locale)} · ${formatHHMM(slot.label, locale)}${fee ? ` · ${fee}` : ''}`}
            changeHref={timeHref}
            changeLabel={d.summary.change}
          />
        </div>
        <StepHeading sub={d.details.lead}>{d.details.heading}</StepHeading>
        <DetailsForm
          action={createBooking.bind(null, locale)}
          hidden={{ service: service.slug, mode, start: slot.start }}
          paymentOptions={allowedPaymentModes(service, mode)}
          feeLabel={fee}
          holdMinutes={settings.holdMinutes}
          t={d.details}
          errors={d.errors}
          pickAnotherHref={timeHref}
          privacyHref={localeHref(locale, '/privacy')}
          turnstileSiteKey={env.turnstile.siteKey ?? null}
          locale={locale}
        />
      </Layout>
    )
  }

  // ----------------------------------------------------------------- step 2: date & time
  const chips = dateChips(avail.days, {
    locale,
    today: avail.today,
    selected: selectedDate,
    t: d.time,
    hrefFor: (date) => bookHref(locale, { service: service.slug, mode, date }),
  })
  const next = selectedDate && day && day.availableCount === 0 ? firstOpenDate(avail.days, selectedDate) : null

  return (
    <Layout stepper={stepper(1)} aside={<SummaryCard heading={d.summary.heading} rows={[...baseRows, ...tail]} changeLabel={d.summary.change} footer={footer} />}>
      <div className="mb-5">
        <CompactSummary
          title={serviceName}
          detail={`${modeLabel} · ${format(d.service.minutes, { n: service.duration_min })}${fee ? ` · ${fee}` : ''}`}
          changeHref={serviceHref}
          changeLabel={d.summary.change}
        />
      </div>
      <StepHeading sub={d.time.tz}>{d.time.heading}</StepHeading>

      {timeParam && !slot?.available && (
        <div className="mb-5">
          <Notice tone="error">{d.errors.slotTaken}</Notice>
        </div>
      )}

      {!selectedDate ? (
        <Notice
          tone="warn"
          action={
            <a href={waLink(clinic.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1fa855] px-5 font-semibold text-white">
              <WhatsAppIcon size={18} /> WhatsApp
            </a>
          }
        >
          {format(d.time.none, { days: avail.doctor.horizon_days })}
        </Notice>
      ) : (
        <>
          <DateStrip chips={chips} labels={{ earlier: d.time.earlier, later: d.time.later, dates: d.time.dates }} />
          <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-paper p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg font-semibold text-green-950">{formatISODate(selectedDate, 'weekdayDate', locale)}</h3>
              {day && day.availableCount > 0 && <span className="text-sm text-muted">{plural(d.time.available, day.availableCount)}</span>}
            </div>
            {day && day.availableCount > 0 ? (
              <SlotGroups
                day={day}
                locale={locale}
                t={d.time}
                hrefFor={(label) => bookHref(locale, { service: service.slug, mode, date: day.date, time: label }, 'flow')}
              />
            ) : (
              <div className="py-6 text-center">
                <p className="text-muted">{format(d.time.closedDay, { date: formatISODate(selectedDate, 'weekdayDate', locale) })}</p>
                {next && (
                  <Link
                    href={bookHref(locale, { service: service.slug, mode, date: next })}
                    scroll={false}
                    className="mt-3 inline-flex h-11 items-center rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-green-900 hover:border-green-700"
                  >
                    {format(d.time.nextAvailable, { date: formatISODate(next, 'weekdayDate', locale) })}
                  </Link>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Layout>
  )
}
