import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { CheckCircle2, MapPin, CalendarClock, Hourglass } from 'lucide-react'
import { getDictionary, getLocale, dictionaryFor } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { formatINR } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { getClinic } from '@/lib/settings'
import { bookingFromCookie } from '@/lib/booking/cookie'
import { isHoldExpired } from '@/lib/booking/policy'
import { clinicContact, messageInput, paidPaiseFor } from '@/lib/booking/notices'
import { googleCalendarLink } from '@/lib/notify/templates/booking'
import { manageUrl } from '@/lib/booking/lifecycle'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { Stepper, Notice, FlowSkeleton } from '@/components/booking/ui'
import { AppointmentTicket } from '@/components/booking/AppointmentTicket'
import { AddToCalendar } from '@/components/booking/AddToCalendar'
import { PendingRefresher } from '@/components/booking/actions-ui'
import { bookHref } from '@/components/booking/BookingFlow'

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary()).booking
  return { title: t.meta.confirmedTitle, robots: { index: false, follow: false } }
}

export default async function ConfirmedPage({ searchParams }: PageProps<'/[locale]/book/confirmed'>) {
  const locale = await getLocale()
  const t = (await getDictionary()).booking
  return (
    <div className="kd-container py-8 pb-16 md:py-12 md:pb-24">
      <Stepper steps={[t.steps.service, t.steps.time, t.steps.details, t.steps.done]} current={4} label={t.steps.label} stepOf={t.steps.stepOf} />
      <Suspense fallback={<FlowSkeleton label={t.time.loading} />}>
        <Confirmed locale={locale} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

const pill = 'inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[0.95rem] font-semibold transition-colors'

async function Confirmed({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const ref = typeof sp.ref === 'string' ? sp.ref.toUpperCase() : ''
  const d = (await dictionaryFor(locale)).booking
  const clinic = await getClinic()
  const waClinic = waLink(clinic.whatsapp, format(d.confirmed.whatsappText, { ref: ref || '—' }))
  const found = await bookingFromCookie(ref)

  const waButton = (
    <a href={waClinic} target="_blank" rel="noopener noreferrer" className={`${pill} bg-[#1fa855] text-white hover:brightness-105`}>
      <WhatsAppIcon size={18} /> {d.confirmed.whatsappClinic}
    </a>
  )

  if (!found) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <CheckCircle2 className="mx-auto size-14 text-green-700" aria-hidden strokeWidth={1.5} />
        <h1 className="mt-4 text-[2rem] leading-tight font-medium text-green-950">{d.meta.confirmedTitle}</h1>
        <p className="mt-3 text-muted">{format(d.confirmed.minimal, { ref: ref || '—' })}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {waButton}
          <Link href={href(locale, '/book')} className={`${pill} border border-line-strong bg-white text-green-900`}>
            {d.confirmed.bookAnother}
          </Link>
        </div>
      </div>
    )
  }

  const { ctx, token } = found
  const [money, input] = await Promise.all([paidPaiseFor(ctx.appt.id), messageInput(ctx, { manageToken: token })])
  const address = clinicContact(clinic).address
  const manage = manageUrl(locale, token)
  const held = ctx.appt.status === 'held'
  const holdGone = held && isHoldExpired(ctx.appt, new Date())

  if (held && !holdGone) {
    return (
      <div className="mx-auto max-w-xl">
        <PendingRefresher />
        <div className="text-center">
          <Hourglass className="mx-auto size-12 animate-pulse text-gold-600" aria-hidden strokeWidth={1.5} />
          <h1 className="mt-4 text-[2rem] leading-tight font-medium text-green-950">{d.confirmed.pending}</h1>
          <p className="mt-3 text-muted">{d.confirmed.pendingLead}</p>
          <Link href={`/${locale}/book/pay?ref=${ctx.appt.ref}`} className="mt-5 inline-flex text-sm font-semibold text-green-800 underline underline-offset-4">
            {d.pay.goToPay}
          </Link>
        </div>
      </div>
    )
  }
  if (holdGone || ctx.appt.status === 'expired' || ctx.appt.status === 'cancelled') {
    return (
      <div className="mx-auto max-w-xl">
        <Notice
          tone="warn"
          title={d.pay.expired}
          action={
            <Link href={bookHref(locale, { service: ctx.service.slug, mode: ctx.appt.mode })} className={`${pill} bg-green-700 text-white`}>
              {d.pay.chooseAgain}
            </Link>
          }
        >
          {d.pay.expiredLead}
        </Notice>
      </div>
    )
  }

  const firstName = ctx.patient.name.trim().split(/\s+/)[0]
  const feeText = formatINR(ctx.appt.fee_paise, locale)
  const moneyNote =
    ctx.appt.fee_paise <= 0
      ? null
      : money.paid > 0
        ? format(d.confirmed.paidNote, { fee: formatINR(money.paid, locale) })
        : format(d.confirmed.payAtClinicNote, { fee: feeText })

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
      <div className="min-w-0 animate-fade-up">
        <span className="flex size-14 items-center justify-center rounded-full bg-green-700 text-white shadow-lift">
          <CheckCircle2 className="size-8" aria-hidden strokeWidth={1.75} />
        </span>
        <p className="kd-eyebrow mt-5 text-gold-700">{d.confirmed.eyebrow}</p>
        <h1 className="mt-2 text-[2.2rem] leading-[1.05] font-medium text-green-950 md:text-5xl">{format(d.confirmed.heading, { name: firstName })}</h1>
        <p className="mt-3 text-[1.02rem] text-muted">{ctx.patient.email ? d.confirmed.leadEmail : d.confirmed.lead}</p>

        <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3">
          <span className="text-sm text-gold-800">{d.confirmed.refLabel}</span>
          <span className="font-mono text-xl font-semibold tracking-[0.2em] text-green-950">{ctx.appt.ref}</span>
        </div>
        {moneyNote && <p className="mt-4 font-medium text-ink">{moneyNote}</p>}

        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          <Link href={manage} className={`${pill} bg-green-700 text-white hover:bg-green-800`}>
            <CalendarClock className="size-[18px]" aria-hidden /> {d.confirmed.manage}
          </Link>
          {waButton}
          {ctx.appt.mode === 'in_clinic' && (
            <a href={clinic.mapUrl} target="_blank" rel="noopener noreferrer" className={`${pill} border border-line-strong bg-white text-green-900 hover:border-green-700 sm:col-span-2`}>
              <MapPin className="size-[18px]" aria-hidden /> {d.confirmed.directions}
            </a>
          )}
        </div>

        <div className="mt-7 max-w-md">
          <AddToCalendar googleUrl={googleCalendarLink(input)} icsUrl={`${manage}/ics`} labels={d.calendar} />
        </div>

        <section className="mt-10 border-t border-line pt-7">
          <h2 className="text-[1.5rem] font-medium text-green-950">{d.confirmed.whatNext}</h2>
          <ol className="mt-4 space-y-3">
            {d.confirmed.next.map((line, i) => (
              <li key={i} className="flex gap-3 text-[0.97rem] leading-relaxed text-ink/85">
                <span className="kd-numeral w-6 shrink-0 text-2xl text-gold-600">{i + 1}</span>
                {line}
              </li>
            ))}
          </ol>
        </section>
      </div>
      <AppointmentTicket ctx={ctx} money={money} locale={locale} d={d} address={address} className="self-start lg:sticky lg:top-28" />
    </div>
  )
}
