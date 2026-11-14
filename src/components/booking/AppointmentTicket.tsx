import type { ReactNode } from 'react'
import { CalendarDays, Clock, MapPin, Video, UserRound, Wallet, Hash } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { formatDate, formatINR } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import type { AppointmentContext } from '@/lib/booking/notices'

type D = Dictionary['booking']

export type TicketMoney = { paid: number; refunded: number }

/** Payment line for an appointment in the patient's language. */
export function paymentLine(ctx: AppointmentContext, money: TicketMoney, d: D, locale: Locale): string {
  const fee = ctx.appt.fee_paise
  if (fee <= 0) return d.paymentStatus.free
  if (money.refunded > 0 && money.refunded >= money.paid) return format(d.paymentStatus.refunded, { amount: formatINR(money.refunded, locale) })
  if (money.refunded > 0) return format(d.paymentStatus.partiallyRefunded, { amount: formatINR(money.refunded, locale), paid: formatINR(money.paid, locale) })
  if (money.paid > 0) return format(d.paymentStatus.paid, { amount: formatINR(money.paid, locale) })
  if (ctx.appt.payment_mode === 'online') return format(d.paymentStatus.pending, { amount: formatINR(fee, locale) })
  return format(d.paymentStatus.due, { amount: formatINR(fee, locale) })
}

const statusTone: Record<string, string> = {
  confirmed: 'bg-green-100 text-green-900',
  held: 'bg-gold-100 text-gold-800',
  completed: 'bg-sky-100 text-sky-900',
  cancelled: 'bg-white/15 text-white',
  expired: 'bg-white/15 text-white',
  no_show: 'bg-white/15 text-white',
}

/** Appointment "ticket": the essentials at a glance, used on confirmation and manage pages. */
export function AppointmentTicket({
  ctx,
  money,
  locale,
  d,
  address,
  extra,
  className,
}: {
  ctx: AppointmentContext
  money: TicketMoney
  locale: Locale
  d: D
  address: string
  extra?: ReactNode
  className?: string
}) {
  const a = ctx.appt
  const struck = a.status === 'cancelled' || a.status === 'expired'
  const rows: { icon: typeof Clock; label: string; value: ReactNode }[] = [
    { icon: CalendarDays, label: d.summary.date, value: formatDate(a.start_at, 'weekdayDate', locale) },
    { icon: Clock, label: d.summary.time, value: `${formatDate(a.start_at, 'time', locale)} – ${formatDate(a.end_at, 'time', locale)}` },
    a.mode === 'video'
      ? { icon: Video, label: d.summary.mode, value: <>{d.modes.video}<span className="mt-0.5 block text-sm font-normal text-muted">{d.summary.videoNote}</span></> }
      : { icon: MapPin, label: d.summary.location, value: address },
    { icon: UserRound, label: d.summary.doctor, value: tx(ctx.doctor.name, locale) },
    { icon: Wallet, label: d.manage.payment, value: paymentLine(ctx, money, d, locale) },
    { icon: Hash, label: d.summary.ref, value: <span className="font-mono tracking-wider">{a.ref}</span> },
  ]
  return (
    <article className={cn('overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper shadow-soft', className)}>
      <header className="relative bg-green-900 px-5 py-5 text-white md:px-6">
        <div className="flex items-start justify-between gap-3">
          <p className="kd-eyebrow text-gold-400">{d.manage.eyebrow}</p>
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', statusTone[a.status] ?? 'bg-white/15 text-white')}>{d.status[a.status]}</span>
        </div>
        <h2 className={cn('mt-2 text-[1.6rem] leading-tight font-medium text-white md:text-[1.85rem]', struck && 'line-through decoration-white/40')}>
          {tx(ctx.service.name, locale)}
        </h2>
        <p className="mt-1 text-sm text-white/75">
          {formatDate(a.start_at, 'weekdayDate', locale)} · {formatDate(a.start_at, 'time', locale)}
        </p>
      </header>
      <dl className="divide-y divide-line">
        {rows.map((r) => (
          <div key={r.label} className="flex items-start gap-3 px-5 py-3.5 md:px-6">
            <r.icon className="mt-0.5 size-[18px] shrink-0 text-green-700" aria-hidden />
            <dt className="sr-only">{r.label}</dt>
            <dd className="min-w-0 text-[0.95rem] font-semibold text-ink">
              <span className="block text-xs font-normal text-muted" aria-hidden>
                {r.label}
              </span>
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      {extra && <div className="border-t border-line px-5 py-4 md:px-6">{extra}</div>}
    </article>
  )
}
