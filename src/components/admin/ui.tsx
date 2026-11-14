import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/components/ui/cn'

/*
 * Admin UI kit: dense, legible, keyboard friendly. Shares the brand tokens with the public site
 * but favours compact controls and plain tables for front-desk use on phones and desktops.
 */

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  back?: { href: string; label: string }
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-sm text-muted hover:text-green-800">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-[1.75rem] leading-tight font-semibold text-green-950 md:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ children, className, title, actions, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; padded?: boolean }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          {title && <h2 className="text-[0.95rem] font-semibold text-ink" style={{ fontFamily: 'var(--font-sans)' }}>{title}</h2>}
          {actions}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, hint, tone = 'neutral', href }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'neutral' | 'green' | 'gold' | 'danger'; href?: string }) {
  const toneCls = { neutral: 'text-ink', green: 'text-green-800', gold: 'text-gold-700', danger: 'text-danger' }[tone]
  const body = (
    <div className="rounded-2xl border border-line bg-white p-4 transition-colors hover:border-line-strong">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className={cn('mt-2 text-2xl font-semibold tabular-nums', toneCls)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  )
  return href ? <Link href={href}>{body}</Link> : body
}

// ----------------------------------------------------------------------------- forms

export function Field({
  label,
  name,
  hint,
  error,
  children,
  className,
  required,
}: {
  label: ReactNode
  name?: string
  hint?: ReactNode
  error?: string
  children: ReactNode
  className?: string
  required?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={name} className="text-sm font-medium text-ink">
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-danger" id={name ? `${name}-error` : undefined}>
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted">{hint}</p>
      )}
    </div>
  )
}

const control =
  'w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-subtle focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none disabled:bg-cream disabled:text-muted aria-[invalid=true]:border-danger'

export function Input({ className, invalid, ...props }: ComponentProps<'input'> & { invalid?: boolean }) {
  return <input id={props.id ?? props.name} aria-invalid={invalid || undefined} className={cn(control, 'h-11', className)} {...props} />
}

export function Textarea({ className, invalid, ...props }: ComponentProps<'textarea'> & { invalid?: boolean }) {
  return <textarea id={props.id ?? props.name} aria-invalid={invalid || undefined} className={cn(control, 'min-h-24', className)} {...props} />
}

export function Select({ className, invalid, children, ...props }: ComponentProps<'select'> & { invalid?: boolean }) {
  return (
    <select id={props.id ?? props.name} aria-invalid={invalid || undefined} className={cn(control, 'h-11 py-0 pr-8', className)} {...props}>
      {children}
    </select>
  )
}

export function Checkbox({ label, hint, className, ...props }: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3', className)}>
      <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-green-700" {...props} />
      <span className="text-sm">
        <span className="font-medium text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  )
}

export function FormNotice({ state }: { state: { ok?: boolean; message?: string; error?: string } }) {
  if (state.ok && state.message)
    return (
      <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
        {state.message}
      </p>
    )
  if (state.error)
    return (
      <p role="alert" className="rounded-xl border border-danger/25 bg-danger-50 px-4 py-2.5 text-sm text-danger">
        {state.error}
      </p>
    )
  return null
}

// ----------------------------------------------------------------------------- tables

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-2xl border border-line bg-white', className)}>
      <table className="w-full min-w-[640px] border-collapse text-sm">{children}</table>
    </div>
  )
}

export function THead({ children }: { children: ReactNode }) {
  return <thead className="bg-cream/60 text-left text-xs font-semibold tracking-wide text-muted uppercase">{children}</thead>
}

export function TH({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn('px-4 py-3 font-semibold', className)}>{children}</th>
}

export function TR({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cn('border-t border-line align-top hover:bg-ivory/60', className)}>{children}</tr>
}

export function TD({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn('px-4 py-3', className)}>{children}</td>
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-white px-6 py-12 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

// ----------------------------------------------------------------------------- chips

const chipTones = {
  neutral: 'bg-cream text-ink border-line',
  green: 'bg-green-50 text-green-800 border-green-200',
  gold: 'bg-gold-50 text-gold-800 border-gold-200',
  danger: 'bg-danger-50 text-danger border-danger/20',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  muted: 'bg-white text-muted border-line',
} as const

export type ChipTone = keyof typeof chipTones

export function Chip({ children, tone = 'neutral', className }: { children: ReactNode; tone?: ChipTone; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', chipTones[tone], className)}>
      {children}
    </span>
  )
}

/** Status → chip tone mapping shared by appointments, payments, notifications, enquiries. */
export const statusTone: Record<string, ChipTone> = {
  held: 'gold',
  confirmed: 'green',
  completed: 'blue',
  no_show: 'danger',
  cancelled: 'muted',
  expired: 'muted',
  created: 'gold',
  authorized: 'gold',
  captured: 'green',
  failed: 'danger',
  refunded: 'muted',
  partially_refunded: 'gold',
  queued: 'gold',
  sent: 'green',
  delivered: 'green',
  read: 'blue',
  skipped: 'muted',
  new: 'gold',
  contacted: 'blue',
  booked: 'green',
  closed: 'muted',
  pending: 'gold',
  approved: 'green',
  rejected: 'muted',
  draft: 'muted',
  scheduled: 'gold',
  published: 'green',
  archived: 'muted',
}

export function StatusChip({ status, label }: { status: string; label?: string }) {
  return <Chip tone={statusTone[status] ?? 'neutral'}>{label ?? status.replace(/_/g, ' ')}</Chip>
}

// ----------------------------------------------------------------------------- navigation helpers

/** Link-based tabs (state lives in the URL). */
export function Tabs({ items, active }: { items: { key: string; label: ReactNode; href: string; count?: number }[]; active: string }) {
  return (
    <nav className="kd-scroll-x mb-5 gap-1 border-b border-line" aria-label="Sections">
      {items.map((it) => (
        <Link
          key={it.key}
          href={it.href}
          aria-current={it.key === active ? 'page' : undefined}
          className={cn(
            '-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap',
            it.key === active ? 'border-green-700 text-green-900' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {it.label}
          {typeof it.count === 'number' && <span className="ml-1.5 rounded-full bg-cream px-1.5 text-xs">{it.count}</span>}
        </Link>
      ))}
    </nav>
  )
}

export function Pagination({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted">
      <span>
        Page {page} of {pages} · {total} total
      </span>
      <div className="flex gap-2">
        {page > 1 && (
          <Link className="rounded-full border border-line bg-white px-3 py-1.5 hover:border-green-700" href={hrefFor(page - 1)}>
            Previous
          </Link>
        )}
        {page < pages && (
          <Link className="rounded-full border border-line bg-white px-3 py-1.5 hover:border-green-700" href={hrefFor(page + 1)}>
            Next
          </Link>
        )}
      </div>
    </div>
  )
}

/** GET search form that keeps other query parameters. */
export function SearchBox({ name = 'q', defaultValue, placeholder, hidden }: { name?: string; defaultValue?: string; placeholder?: string; hidden?: Record<string, string | undefined> }) {
  return (
    <form className="flex w-full max-w-sm gap-2" role="search">
      {Object.entries(hidden ?? {}).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <Input name={name} defaultValue={defaultValue} placeholder={placeholder ?? 'Search…'} className="h-10" />
      <button className="h-10 rounded-xl border border-line-strong bg-white px-4 text-sm font-medium hover:border-green-700">Search</button>
    </form>
  )
}

/** Description list used on detail pages. */
export function DetailList({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[minmax(9rem,auto)_1fr]">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="font-medium text-ink">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
