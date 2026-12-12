import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { Clock3 } from 'lucide-react'
import { getDictionary, getLocale, dictionaryFor } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { formatDate } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { getClinic } from '@/lib/settings'
import { bookingFromCookie } from '@/lib/booking/cookie'
import { allowedPaymentModes, isHoldExpired } from '@/lib/booking/policy'
import { clinicContact, paidPaiseFor } from '@/lib/booking/notices'
import { createOrderForAppointment, type CheckoutInit } from '@/lib/payments'
import { switchToPayAtClinic } from '../actions'
import { Stepper, Notice, StepHeading, FlowSkeleton } from '@/components/booking/ui'
import { AppointmentTicket } from '@/components/booking/AppointmentTicket'
import { PaymentStep } from '@/components/booking/PaymentStep'
import { PendingButton } from '@/components/booking/actions-ui'
import { bookHref } from '@/components/booking/BookingFlow'

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary()).booking
  return { title: t.meta.payTitle, robots: { index: false, follow: false } }
}

export default async function PayStepPage({ searchParams }: PageProps<'/[locale]/book/pay'>) {
  const locale = await getLocale()
  const t = (await getDictionary()).booking
  return (
    <div className="kd-container py-8 pb-16 md:py-12 md:pb-24">
      <Stepper steps={[t.steps.service, t.steps.time, t.steps.details, t.steps.payment]} current={3} label={t.steps.label} stepOf={t.steps.stepOf} />
      <Suspense fallback={<FlowSkeleton label={t.time.loading} />}>
        <PayContent locale={locale} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function PayContent({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const ref = typeof sp.ref === 'string' ? sp.ref.toUpperCase() : ''
  const d = (await dictionaryFor(locale)).booking
  const found = await bookingFromCookie(ref)

  if (!found) {
    return (
      <div className="max-w-xl">
        <Notice tone="info" title={d.pay.heading} action={ref ? <Link href={href(locale, `/pay/${ref}`)} className="inline-flex h-11 items-center rounded-full bg-green-700 px-5 font-semibold text-white">{d.pay.goToPay}</Link> : undefined}>
          {d.pay.lost}
        </Notice>
      </div>
    )
  }
  const { ctx } = found
  if (ctx.appt.status === 'confirmed' || ctx.appt.status === 'completed') redirect(`/${locale}/book/confirmed?ref=${ref}`)

  const retry = bookHref(locale, { service: ctx.service.slug, mode: ctx.appt.mode })
  if (ctx.appt.status !== 'held' || isHoldExpired(ctx.appt, new Date())) {
    return (
      <div className="max-w-xl">
        <Notice
          tone="warn"
          title={d.pay.expired}
          action={<Link href={retry} className="inline-flex h-11 items-center rounded-full bg-green-700 px-5 font-semibold text-white">{d.pay.chooseAgain}</Link>}
        >
          {d.pay.expiredLead}
        </Notice>
      </div>
    )
  }

  let init: CheckoutInit | null = null
  try {
    init = await createOrderForAppointment(ctx.appt.id)
  } catch (err) {
    console.error('[booking] checkout init failed', ctx.appt.ref, err instanceof Error ? err.message : err)
  }
  const [clinic, money] = await Promise.all([getClinic(), paidPaiseFor(ctx.appt.id)])
  const canPayAtClinic = allowedPaymentModes(ctx.service, ctx.appt.mode).includes('at_clinic')

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
      <div className="min-w-0">
        <StepHeading sub={d.pay.lead}>{d.pay.heading}</StepHeading>
        {ctx.appt.hold_expires_at && (
          <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-gold-50 px-3.5 py-1.5 text-sm font-medium text-gold-800">
            <Clock3 className="size-4" aria-hidden />
            {format(d.pay.holdLeft, { time: formatDate(ctx.appt.hold_expires_at, 'time', locale) })}
          </p>
        )}
        {!init && (
          <div className="mb-5">
            <Notice tone="warn" title={d.pay.unavailable}>
              {canPayAtClinic ? d.pay.unavailableLead : d.errors.generic}
            </Notice>
          </div>
        )}
        <PaymentStep
          locale={locale}
          appointmentRef={ctx.appt.ref}
          init={init}
          patient={{ name: ctx.patient.name, phone: ctx.patient.phone, email: ctx.patient.email }}
          holdExpiresAt={ctx.appt.hold_expires_at}
          successUrl={`/${locale}/book/confirmed?ref=${ctx.appt.ref}`}
          serviceName={tx(ctx.service.name, locale)}
          placeholder={d.pay.placeholder}
        />
        {canPayAtClinic && (
          <form action={switchToPayAtClinic.bind(null, locale, ctx.appt.ref)} className="mt-6 flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">{d.pay.orPayAtClinic}</p>
            <PendingButton variant="light" pending={d.pay.switching}>
              {d.pay.switchToClinic}
            </PendingButton>
          </form>
        )}
      </div>
      <AppointmentTicket ctx={ctx} money={money} locale={locale} d={d} address={clinicContact(clinic).address} className="self-start lg:sticky lg:top-28" />
    </div>
  )
}
