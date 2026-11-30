import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { CalendarClock, CircleCheck, CircleAlert, Clock3, FileText, Hourglass, Store } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { getClinic } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { formatDate, formatINR } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { bookingFromCookie } from '@/lib/booking/cookie'
import { desc, eq } from 'drizzle-orm'
import { db, payments } from '@/lib/db'
import { createOrderForAppointment, listAppointmentDocuments, PaymentError, type CheckoutInit } from '@/lib/payments'
import { loadAppointment } from '@/lib/payments/data'
import { isPast } from '@/lib/payments/math'
import { CheckoutPanel } from '@/components/payments/CheckoutPanel'
import { ButtonLink } from '@/components/ui/Button'
import { PillBadge } from '@/components/ui/primitives'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary()
  return {
    title: t.payments.payPage.metaTitle,
    description: t.payments.payPage.metaDescription,
    robots: { index: false, follow: false },
  }
}

export default async function PayPage({ params, searchParams }: PageProps<'/[locale]/pay/[ref]'>) {
  const t = (await getDictionary()).payments.payPage
  return (
    <section className="kd-container py-10 md:py-16">
      <p className="kd-eyebrow text-gold-700">{t.eyebrow}</p>
      <h1 className="mt-2 text-[2.1rem] leading-tight font-medium text-green-950 md:text-5xl">{t.title}</h1>
      <Suspense fallback={<PaySkeleton />}>
        <PayContent params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  )
}

function PaySkeleton() {
  return (
    <div className="mt-8 grid gap-6 md:grid-cols-[1fr_1.1fr]" aria-hidden>
      <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-cream" />
      <div className="h-80 animate-pulse rounded-[var(--radius-card)] bg-cream" />
    </div>
  )
}

type Dict = Awaited<ReturnType<typeof getDictionary>>['payments']['payPage']

function StateCard({
  icon,
  tone = 'neutral',
  title,
  body,
  children,
  testId,
}: {
  icon: ReactNode
  tone?: 'neutral' | 'green' | 'gold' | 'danger'
  title: string
  body?: string
  children?: ReactNode
  testId?: string
}) {
  const tones = {
    neutral: 'bg-paper border-line',
    green: 'bg-green-50 border-green-200',
    gold: 'bg-gold-50 border-gold-200',
    danger: 'bg-danger-50 border-danger/20',
  }
  return (
    <div className={cn('rounded-[var(--radius-card)] border p-6 sm:p-7', tones[tone])} data-testid={testId}>
      <div className="flex items-start gap-3">
        <span className="mt-1 shrink-0">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-[1.6rem] leading-tight font-medium text-green-950">{title}</h2>
          {body && <p className="mt-2 leading-relaxed text-ink/80">{body}</p>}
        </div>
      </div>
      {children && <div className="mt-5 flex flex-wrap gap-3">{children}</div>}
    </div>
  )
}

function Documents({ t, docs, locale }: { t: Dict; docs: Awaited<ReturnType<typeof listAppointmentDocuments>>; locale: Locale }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5 sm:p-6" data-testid="pay-documents">
      <h2 className="text-xl font-medium text-green-950">{t.documents}</h2>
      {docs.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t.noDocuments}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="flex items-center gap-2.5">
                <FileText aria-hidden className="size-5 text-gold-600" />
                <span>
                  <span className="block text-sm font-semibold text-ink">
                    {d.kind === 'credit_note' ? t.creditNote : t.invoice} · {d.number}
                  </span>
                  <span className="block text-xs text-muted">
                    {formatDate(d.issuedAt, 'date', locale)} · {formatINR(d.totalPaise, locale)}
                  </span>
                </span>
              </span>
              <a href={d.downloadUrl} className="text-sm font-semibold text-green-800 underline-offset-4 hover:underline" target="_blank" rel="noopener">
                {t.download}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

async function PayContent({
  params,
  searchParams,
}: {
  params: PageProps<'/[locale]/pay/[ref]'>['params']
  searchParams: PageProps<'/[locale]/pay/[ref]'>['searchParams']
}) {
  // Request-time only: payment state must never come from a prerender.
  await connection()
  const [{ ref: rawRef }, sp, locale, dict, clinic] = await Promise.all([params, searchParams, getLocale(), getDictionary(), getClinic()])
  const t = dict.payments.payPage
  const ref = decodeURIComponent(rawRef).trim().toUpperCase()
  const support = (
    <ButtonLink href={waLink(clinic.whatsapp, format(t.supportMessage, { ref }))} variant="light" icon={<WhatsAppIcon size={18} className="text-[#1fa855]" />}>
      {t.support}
    </ButtonLink>
  )
  const wrap = (node: ReactNode) => <div className="mt-8 max-w-2xl">{node}</div>

  if (!/^[A-Z0-9]{6,12}$/.test(ref)) {
    return wrap(<StateCard icon={<CircleAlert className="size-6 text-danger" />} title={t.notFoundTitle} body={t.notFoundBody} testId="pay-not-found">{support}</StateCard>)
  }
  if (!(await rateLimit('pay-page', await clientIp(), 30, 600))) {
    return wrap(<StateCard icon={<Hourglass className="size-6 text-gold-600" />} tone="gold" title={t.rateLimited} />)
  }
  const appt = await loadAppointment({ ref })
  if (!appt) {
    return wrap(<StateCard icon={<CircleAlert className="size-6 text-danger" />} title={t.notFoundTitle} body={t.notFoundBody} testId="pay-not-found">{support}</StateCard>)
  }

  const pays = db
    .select({
      id: payments.id,
      status: payments.status,
      amount_paise: payments.amount_paise,
      refunded_paise: payments.refunded_paise,
      provider: payments.provider,
      razorpay_payment_link_id: payments.razorpay_payment_link_id,
    })
    .from(payments)
    .where(eq(payments.appointment_id, appt.id))
    .orderBy(desc(payments.created_at))
    .all()
  const captured = pays.find((p) => ['captured', 'partially_refunded'].includes(p.status))
  const refunded = pays.find((p) => p.status === 'refunded')
  const authorized = pays.find((p) => p.status === 'authorized')
  // The ref is short and appears in messages, so on its own it shows only what is needed to pay.
  // Contact details and invoice PDFs need the browser that made the booking (its signed cookie);
  // patients get their invoices with receipts and on the manage page.
  const ownBooking = Boolean(await bookingFromCookie(appt.ref))
  const docs = ownBooking ? await listAppointmentDocuments(appt.id) : []

  const holdActive = appt.status === 'held' && !!appt.hold_expires_at && !isPast(appt.hold_expires_at)
  const serviceName = appt.service ? tx(appt.service.name, locale) : ''
  const bookHref = href(locale, `/book${appt.service ? `?service=${encodeURIComponent(appt.service.slug)}` : ''}`)
  const patient = appt.patient

  let statusLabel = t.statuses.awaiting
  let statusTone: 'green' | 'gold' | 'neutral' | 'danger' = 'gold'
  if (captured) {
    statusLabel = captured.status === 'partially_refunded' ? t.statuses.partiallyRefunded : t.statuses.paid
    statusTone = 'green'
  } else if (refunded) {
    statusLabel = t.statuses.refunded
    statusTone = 'neutral'
  } else if (authorized) {
    statusLabel = t.statuses.processing
  } else if (appt.payment_mode === 'at_clinic') {
    statusLabel = t.statuses.atClinic
    statusTone = 'neutral'
  }

  const summary = (
    <aside className="rounded-[var(--radius-card)] border border-line bg-ivory p-5 sm:p-6" data-testid="pay-summary">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-medium text-green-950">{t.summary}</h2>
        <PillBadge tone={statusTone === 'neutral' ? 'neutral' : statusTone}>{statusLabel}</PillBadge>
      </div>
      <dl className="mt-4 space-y-3 text-[0.95rem]">
        <div>
          <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.service}</dt>
          <dd className="mt-0.5 font-medium text-ink">{serviceName}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.date}</dt>
          <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
            <CalendarClock aria-hidden className="size-4 text-gold-600" />
            {formatDate(appt.start_at, 'weekdayDate', locale)}, {formatDate(appt.start_at, 'time', locale)}
          </dd>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.mode}</dt>
            <dd className="mt-0.5 font-medium text-ink">{t.modes[appt.mode]}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.ref}</dt>
            <dd className="mt-0.5 font-mono font-semibold tracking-wider text-ink">{appt.ref}</dd>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {patient && (
            <div>
              <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.patient}</dt>
              <dd className="mt-0.5 font-medium text-ink">{patient.name.split(/\s+/)[0]}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{t.amount}</dt>
            <dd className="mt-0.5 font-semibold text-green-900 tabular-nums">{formatINR(captured?.amount_paise ?? appt.fee_paise, locale)}</dd>
          </div>
        </div>
      </dl>
    </aside>
  )

  let main: ReactNode
  if (captured && ['confirmed', 'completed', 'no_show'].includes(appt.status)) {
    main = (
      <>
        <StateCard icon={<CircleCheck className="size-6 text-green-700" />} tone="green" title={t.paidTitle} body={t.paidBody} testId="pay-paid" />
        {ownBooking && <Documents t={t} docs={docs} locale={locale} />}
      </>
    )
  } else if ((captured || refunded) && ['expired', 'cancelled'].includes(appt.status) && pays.some((p) => p.refunded_paise > 0)) {
    main = (
      <>
        <StateCard icon={<CircleAlert className="size-6 text-gold-600" />} tone="gold" title={t.conflictTitle} body={t.conflictBody} testId="pay-conflict">
          <ButtonLink href={bookHref}>{t.bookAgain}</ButtonLink>
          {support}
        </StateCard>
        {docs.length > 0 && <Documents t={t} docs={docs} locale={locale} />}
      </>
    )
  } else if (authorized || (captured && appt.status === 'held')) {
    main = (
      <StateCard icon={<Hourglass className="size-6 text-gold-600" />} tone="gold" title={t.processingTitle} body={t.processingBody} testId="pay-processing">
        <ButtonLink href={href(locale, `/pay/${appt.ref}`)} variant="light">
          {t.refresh}
        </ButtonLink>
        {support}
      </StateCard>
    )
  } else if (holdActive && appt.payment_mode === 'online' && appt.fee_paise > 0) {
    let init: CheckoutInit | null = null
    let unavailable = false
    try {
      init = await createOrderForAppointment(appt.id)
    } catch (err) {
      if (!(err instanceof PaymentError)) console.error('[pay] order creation failed', err instanceof Error ? err.message : err)
      unavailable = true
    }
    const errorKey = typeof sp.error === 'string' && sp.error in t.errors ? (sp.error as keyof Dict['errors']) : null
    main = unavailable || !init ? (
      <StateCard icon={<Store className="size-6 text-gold-600" />} tone="gold" title={t.unavailableTitle} body={t.unavailableBody}>
        {support}
      </StateCard>
    ) : (
      <>
        {errorKey && (
          <p role="alert" className="rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3 text-sm text-danger" data-testid="pay-error">
            {t.errors[errorKey]}
          </p>
        )}
        <CheckoutPanel
          locale={locale}
          appointmentRef={appt.ref}
          init={init}
          patient={ownBooking && patient ? { name: patient.name, phone: patient.phone, email: patient.email ?? null } : { name: '', phone: '', email: null }}
          holdExpiresAt={appt.hold_expires_at}
          successUrl={href(locale, `/pay/${appt.ref}?paid=1`)}
          serviceName={serviceName}
        />
      </>
    )
  } else if (appt.status === 'held' || appt.status === 'expired') {
    main = (
      <StateCard icon={<Clock3 className="size-6 text-gold-600" />} tone="gold" title={t.expiredTitle} body={t.expiredBody} testId="pay-expired">
        <ButtonLink href={bookHref}>{t.bookAgain}</ButtonLink>
        {support}
      </StateCard>
    )
  } else if (appt.status === 'cancelled') {
    main = (
      <>
        <StateCard icon={<CircleAlert className="size-6 text-muted" />} title={t.cancelledTitle} body={t.cancelledBody} testId="pay-cancelled">
          <ButtonLink href={bookHref}>{t.bookAgain}</ButtonLink>
          {support}
        </StateCard>
        {docs.length > 0 && <Documents t={t} docs={docs} locale={locale} />}
      </>
    )
  } else {
    main = (
      <>
        <StateCard icon={<Store className="size-6 text-green-700" />} title={t.atClinicTitle} body={t.atClinicBody} testId="pay-at-clinic">
          {support}
        </StateCard>
        {docs.length > 0 && <Documents t={t} docs={docs} locale={locale} />}
      </>
    )
  }

  return (
    <div className="mt-8 grid items-start gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10">
      {summary}
      <div className="space-y-5">{main}</div>
    </div>
  )
}
