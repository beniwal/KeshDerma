import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense, type ReactNode } from 'react'
import { CalendarClock, ChevronDown, CreditCard, FileText, ShieldCheck, XCircle } from 'lucide-react'
import { getDictionary, getLocale, dictionaryFor } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { format, plural } from '@/i18n/translate'
import { formatDate, formatINR, formatISODate } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { isISODate, istToday } from '@/lib/time'
import { getBookingSettingsFresh, getClinic } from '@/lib/settings'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { appointmentIdForToken } from '@/lib/booking/tokens'
import { clinicContact, loadAppointment, messageInput, paidPaiseFor } from '@/lib/booking/notices'
import { loadAvailability } from '@/lib/booking/data'
import { canPatientCancel, canPatientReschedule, isHoldExpired, isLive, refundAmount, refundPercentFor } from '@/lib/booking/policy'
import { googleCalendarLink } from '@/lib/notify/templates/booking'
import { listAppointmentDocuments } from '@/lib/payments'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { Eyebrow } from '@/components/ui/primitives'
import { Notice, FlowSkeleton } from '@/components/booking/ui'
import { AppointmentTicket } from '@/components/booking/AppointmentTicket'
import { AddToCalendar } from '@/components/booking/AddToCalendar'
import { DateStrip } from '@/components/booking/DateStrip'
import { SlotGroups, dateChips, firstOpenDate } from '@/components/booking/SlotPicker'
import { ManageForm } from '@/components/booking/ManageForm'
import { cancelByToken, rescheduleByToken } from './actions'

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary()).booking
  return { title: t.meta.manageTitle, robots: { index: false, follow: false, nocache: true }, referrer: 'no-referrer' }
}

/** Patient self-service page behind the private manage link. Everything is request-time. */
export default async function ManagePage({ params, searchParams }: PageProps<'/[locale]/appointment/[token]'>) {
  const locale = await getLocale()
  const t = (await getDictionary()).booking
  return (
    <div className="kd-container py-8 pb-16 md:py-12 md:pb-24">
      <Eyebrow>{t.manage.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[2.15rem] leading-[1.05] font-medium text-green-950 md:text-5xl">{t.meta.manageTitle}</h1>
      <div className="mt-7">
        <Suspense fallback={<FlowSkeleton label={t.time.loading} />}>
          <Manage locale={locale} params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  )
}

type SP = Record<string, string | string[] | undefined>
const one = (sp: SP, k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : undefined)
const card = 'rounded-[var(--radius-card)] border border-line bg-paper p-5 md:p-6'

async function Manage({ locale, params, searchParams }: { locale: Locale; params: Promise<{ token: string }>; searchParams: Promise<SP> }) {
  const [{ token }, sp] = await Promise.all([params, searchParams])
  const d = (await dictionaryFor(locale)).booking
  const clinic = await getClinic()
  const help = (
    <a
      href={waLink(clinic.whatsapp)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1fa855] px-5 font-semibold text-white"
    >
      <WhatsAppIcon size={18} /> {d.manage.help}
    </a>
  )

  if (!(await rateLimit('manage-view', await clientIp(), 60, 600))) {
    return <Notice tone="warn">{d.errors.rateLimited}</Notice>
  }
  const id = await appointmentIdForToken(token)
  const ctx = id ? await loadAppointment(id) : null
  if (!ctx) {
    return (
      <div className="max-w-xl space-y-4">
        <Notice tone="warn">{d.errors.notFound}</Notice>
        {help}
      </div>
    )
  }

  const now = new Date()
  const [settings, money, input, docs] = await Promise.all([
    getBookingSettingsFresh(),
    paidPaiseFor(ctx.appt.id),
    messageInput(ctx, { manageToken: token }),
    listAppointmentDocuments(ctx.appt.id).catch(() => []),
  ])
  const a = ctx.appt
  const live = isLive(a, now)
  const past = Date.parse(a.end_at) < now.getTime()
  const canMove = canPatientReschedule(a, now, settings)
  const canCancel = canPatientCancel(a, now, settings)
  const base = `/${locale}/appointment/${token}`
  const address = clinicContact(clinic).address
  const unpaidOnline = a.status === 'held' && !isHoldExpired(a, now) && a.payment_mode === 'online' && money.paid === 0
  const done = one(sp, 'done')
  const refund = Number(one(sp, 'refund') ?? 0)

  // Refund preview for cancellation.
  const netPaid = Math.max(0, money.paid - money.refunded)
  const percent = refundPercentFor(a.start_at, now, settings)
  const refundPreview =
    netPaid <= 0
      ? d.manage.noCharge
      : percent >= 100
        ? format(d.manage.refundFull, { amount: formatINR(netPaid, locale) })
        : percent > 0
          ? format(d.manage.refundPartial, { percent, amount: formatINR(refundAmount(netPaid, percent), locale), hours: settings.fullRefundBeforeHours })
          : d.manage.refundNone

  // Reschedule picker (only when asked for, to keep the page light).
  const wantsMove = canMove && (one(sp, 'r') === '1' || Boolean(one(sp, 'date')))
  let picker: ReactNode = null
  if (wantsMove) {
    const today = istToday(now)
    const days = await loadAvailability(ctx.doctor, ctx.service, today, ctx.doctor.horizon_days, { excludeAppointmentId: a.id, now })
    const dateParam = one(sp, 'date')
    const selected = dateParam && isISODate(dateParam) && days.some((x) => x.date === dateParam) ? dateParam : firstOpenDate(days)
    const day = days.find((x) => x.date === selected)
    const time = one(sp, 'time')
    const slot = day && time ? day.slots.find((s) => s.label === time && s.available) : undefined
    const chips = dateChips(days, { locale, today, selected: selected ?? null, t: d.time, hrefFor: (date) => `${base}?r=1&date=${date}#reschedule` })
    picker = (
      <div className="mt-5 space-y-5">
        <DateStrip chips={chips} labels={{ earlier: d.time.earlier, later: d.time.later, dates: d.time.dates }} />
        {day && day.availableCount > 0 ? (
          <div className="rounded-2xl border border-line bg-ivory/60 p-4">
            <p className="mb-4 font-semibold text-green-950">
              {formatISODate(day.date, 'weekdayDate', locale)} <span className="text-sm font-normal text-muted">· {plural(d.time.available, day.availableCount)}</span>
            </p>
            <SlotGroups day={day} locale={locale} t={d.time} selectedStart={slot?.start} hrefFor={(label) => `${base}?date=${day.date}&time=${label}#confirm-move`} />
          </div>
        ) : (
          <p className="text-muted">{selected ? format(d.time.closedDay, { date: formatISODate(selected, 'weekdayDate', locale) }) : format(d.time.none, { days: ctx.doctor.horizon_days })}</p>
        )}
        {slot && (
          <div id="confirm-move" className="scroll-mt-28 rounded-2xl border border-green-200 bg-green-50 p-4">
            <p className="mb-3 font-semibold text-green-950">
              {format(d.manage.confirmMove, { when: `${formatDate(slot.start, 'weekdayDate', locale)}, ${formatDate(slot.start, 'time', locale)}` })}
            </p>
            <ManageForm
              action={rescheduleByToken.bind(null, locale, token)}
              hidden={{ start: slot.start }}
              submit={d.manage.confirmMoveButton}
              pending={d.manage.moving}
              errors={d.errors}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
      <div className="min-w-0 space-y-5">
        {done === 'moved' && live && (
          <Notice tone="success">{format(d.manage.moved, { when: `${formatDate(a.start_at, 'weekdayDate', locale)}, ${formatDate(a.start_at, 'time', locale)}` })}</Notice>
        )}
        {done === 'cancelled' && a.status === 'cancelled' && (
          <Notice tone="info" title={d.manage.cancelled}>
            {refund > 0 ? format(d.manage.cancelledRefund, { amount: formatINR(refund, locale) }) : null}
          </Notice>
        )}

        {unpaidOnline && (
          <section className={`${card} border-gold-200 bg-gold-50`}>
            <h2 className="flex items-center gap-2 text-[1.45rem] leading-tight font-medium text-green-950">
              <CreditCard className="size-5 text-gold-700" aria-hidden /> {d.manage.payNow}
            </h2>
            <p className="mt-1.5 text-sm text-gold-800">{format(d.manage.payNowLead, { time: formatDate(a.hold_expires_at!, 'time', locale) })}</p>
            <Link href={href(locale, `/pay/${a.ref}`)} className="mt-4 inline-flex h-12 items-center rounded-full bg-green-700 px-6 font-semibold text-white hover:bg-green-800">
              {d.manage.payNow} · {formatINR(a.fee_paise, locale)}
            </Link>
          </section>
        )}

        {a.status === 'cancelled' && (
          <section className={card}>
            <p className="flex items-center gap-2 font-semibold text-ink">
              <XCircle className="size-5 text-muted" aria-hidden />
              {a.cancelled_at ? format(d.manage.cancelledOn, { date: formatDate(a.cancelled_at, 'dateTime', locale) }) : d.status.cancelled}
            </p>
            <Link href={href(locale, '/book')} className="mt-4 inline-flex h-12 items-center rounded-full bg-green-700 px-6 font-semibold text-white">
              {d.manage.bookAgain}
            </Link>
          </section>
        )}
        {past && a.status !== 'cancelled' && <Notice tone="info">{d.manage.past}</Notice>}

        {live && !past && (
          <section id="reschedule" className={`${card} scroll-mt-28`}>
            <h2 className="flex items-center gap-2 text-[1.45rem] leading-tight font-medium text-green-950">
              <CalendarClock className="size-5 text-green-700" aria-hidden /> {d.manage.reschedule}
            </h2>
            {canMove ? (
              <>
                <p className="mt-1.5 text-sm text-muted">
                  {d.manage.rescheduleLead}{' '}
                  {format(d.manage.rescheduleUntil, { time: `${formatDate(new Date(Date.parse(a.start_at) - settings.rescheduleCutoffHours * 3_600_000), 'dateTime', locale)}` })}
                </p>
                {wantsMove ? (
                  picker
                ) : (
                  <Link href={`${base}?r=1#reschedule`} className="mt-4 inline-flex h-12 items-center rounded-full border border-line-strong bg-white px-6 font-semibold text-green-900 hover:border-green-700">
                    {d.manage.reschedule}
                  </Link>
                )}
              </>
            ) : (
              <p className="mt-1.5 text-sm text-muted">{format(d.manage.rescheduleClosed, { hours: settings.rescheduleCutoffHours })}</p>
            )}
          </section>
        )}

        {live && !past && (
          <section className={card}>
            {canCancel ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <h2 className="flex items-center gap-2 text-[1.45rem] leading-tight font-medium text-green-950">
                    <XCircle className="size-5 text-danger" aria-hidden /> {d.manage.cancel}
                  </h2>
                  <ChevronDown className="size-5 text-muted transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="mt-2 text-sm text-muted">{d.manage.cancelLead}</p>
                <p className="mt-3 rounded-2xl bg-cream px-4 py-3 text-sm font-medium text-ink">{refundPreview}</p>
                <div className="mt-4">
                  <ManageForm action={cancelByToken.bind(null, locale, token)} submit={d.manage.cancelConfirm} pending={d.manage.cancelling} errors={d.errors} variant="danger">
                    <label className="block text-sm font-semibold text-ink" htmlFor="cancel-reason">
                      {d.manage.reason}
                    </label>
                    <select id="cancel-reason" name="reason" className="h-12 w-full rounded-2xl border border-line-strong bg-white px-4 text-[0.95rem]">
                      <option value="">—</option>
                      {d.manage.reasons.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </ManageForm>
                </div>
              </details>
            ) : (
              <>
                <h2 className="flex items-center gap-2 text-[1.45rem] leading-tight font-medium text-green-950">
                  <XCircle className="size-5 text-muted" aria-hidden /> {d.manage.cancel}
                </h2>
                <p className="mt-1.5 text-sm text-muted">{format(d.manage.cancelClosed, { hours: settings.cancelCutoffHours })}</p>
              </>
            )}
          </section>
        )}

        {docs.length > 0 && (
          <section className={card}>
            <h2 className="flex items-center gap-2 text-[1.45rem] leading-tight font-medium text-green-950">
              <FileText className="size-5 text-green-700" aria-hidden /> {d.manage.documents}
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {docs.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span>
                    <span className="block font-semibold text-ink">{doc.number}</span>
                    <span className="text-muted">
                      {formatDate(doc.issuedAt, 'date', locale)} · {formatINR(doc.totalPaise, locale)}
                    </span>
                  </span>
                  <a href={doc.downloadUrl} className="rounded-full border border-line-strong px-4 py-2 font-semibold text-green-900 hover:border-green-700">
                    {d.manage.download}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
          {help}
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="size-3.5 shrink-0" aria-hidden /> {d.manage.privacyNote}
          </p>
        </div>
      </div>

      <div className="order-first space-y-5 self-start lg:order-none lg:sticky lg:top-28">
        <AppointmentTicket
          ctx={ctx}
          money={money}
          locale={locale}
          d={d}
          address={address}
          extra={live && !past ? <AddToCalendar googleUrl={googleCalendarLink(input)} icsUrl={`${base}/ics`} labels={d.calendar} /> : undefined}
        />
      </div>
    </div>
  )
}
