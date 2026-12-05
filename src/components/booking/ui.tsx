import Link from 'next/link'
import type { ReactNode } from 'react'
import { Check, Clock, MapPin, Video, CalendarDays, Stethoscope, Wallet, UserRound, IdCard } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { format } from '@/i18n/translate'

/** Booking progress: a thin bar with "Step n of N" on phones, numbered steps on larger screens. */
export function Stepper({ steps, current, label, stepOf }: { steps: string[]; current: number; label: string; stepOf: string }) {
  const total = steps.length
  const shown = Math.min(current, total - 1)
  return (
    <nav aria-label={label} className="mb-6 md:mb-8">
      <div className="md:hidden">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-semibold text-green-900">{steps[shown]}</span>
          <span className="text-muted">{format(stepOf, { n: shown + 1, total })}</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full rounded-full bg-green-700 transition-[width] duration-500" style={{ width: `${((shown + 1) / total) * 100}%` }} />
        </div>
      </div>
      <ol className="hidden items-center gap-3 md:flex">
        {steps.map((s, i) => {
          const done = i < current
          const active = i === current
          return (
            <li key={s} className="flex items-center gap-3" aria-current={active ? 'step' : undefined}>
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full border text-sm font-semibold tabular-nums',
                  done && 'border-green-700 bg-green-700 text-white',
                  active && 'border-green-800 bg-white text-green-900 ring-4 ring-green-100',
                  !done && !active && 'border-line-strong bg-white text-subtle',
                )}
              >
                {done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <span className={cn('text-sm font-medium', active ? 'text-green-950' : done ? 'text-green-800' : 'text-muted')}>{s}</span>
              {i < total - 1 && <span aria-hidden className={cn('h-px w-8 lg:w-14', done ? 'bg-green-600' : 'bg-line-strong')} />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export type SummaryRow = { icon: 'service' | 'mode' | 'video' | 'date' | 'time' | 'fee' | 'doctor' | 'patient'; label: string; value: ReactNode; changeHref?: string }

const icons = { service: Stethoscope, mode: MapPin, video: Video, date: CalendarDays, time: Clock, fee: Wallet, doctor: UserRound, patient: IdCard }

/** Booking summary (sticky aside on desktop). */
export function SummaryCard({ heading, rows, changeLabel, footer, className }: { heading: string; rows: SummaryRow[]; changeLabel: string; footer?: ReactNode; className?: string }) {
  return (
    <aside className={cn('rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-soft md:p-6', className)}>
      <p className="kd-eyebrow text-gold-700">{heading}</p>
      <dl className="mt-4 space-y-3.5">
        {rows.map((r) => {
          const Icon = icons[r.icon]
          return (
            <div key={r.label} className="flex items-start gap-3">
              <Icon className="mt-0.5 size-[18px] shrink-0 text-green-700" aria-hidden />
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted">{r.label}</dt>
                <dd className="text-[0.95rem] font-semibold text-ink">{r.value}</dd>
              </div>
              {r.changeHref && (
                <Link href={r.changeHref} className="text-xs font-semibold text-green-800 underline-offset-4 hover:underline">
                  {changeLabel}
                </Link>
              )}
            </div>
          )
        })}
      </dl>
      {footer && <div className="mt-5 border-t border-line pt-4 text-sm text-muted">{footer}</div>}
    </aside>
  )
}

/** One-line selection summary for phones (above the current step). */
export function CompactSummary({ title, detail, changeHref, changeLabel }: { title: string; detail: string; changeHref: string; changeLabel: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3 lg:hidden">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-800">
        <Stethoscope className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{title}</span>
        <span className="block truncate text-xs text-muted">{detail}</span>
      </span>
      <Link href={changeHref} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-green-900">
        {changeLabel}
      </Link>
    </div>
  )
}

/** Calm notice box. */
export function Notice({ tone = 'info', title, children, action }: { tone?: 'info' | 'warn' | 'error' | 'success'; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const tones = {
    info: 'border-green-200 bg-green-50 text-green-950',
    success: 'border-green-200 bg-green-50 text-green-950',
    warn: 'border-gold-200 bg-gold-50 text-gold-800',
    error: 'border-danger/25 bg-danger-50 text-danger',
  }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-2xl border px-4 py-3.5 text-[0.95rem]', tones[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title ? 'mt-1' : false, 'leading-relaxed')}>{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function StepHeading({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-5">
      <h2 className="text-[1.75rem] leading-tight font-medium text-green-950 md:text-[2rem]">{children}</h2>
      {sub && <p className="mt-1.5 text-[0.95rem] text-muted">{sub}</p>}
    </div>
  )
}

/** Skeleton shown in the static shell while request-time availability streams in. */
export function FlowSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <p className="sr-only">{label}</p>
      <div className="mb-8 h-8 w-full max-w-md rounded-full bg-line/70" />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-56 rounded-[var(--radius-card)] border border-line bg-paper" />
        ))}
      </div>
    </div>
  )
}
