import type { ReactNode } from 'react'
import { cn } from './cn'

export type Brand = 'kesh' | 'derma' | 'both'

/** Accent classes per sub-brand: Kesh (hair) is green, Derma (skin) is gold. */
export const brandAccent: Record<Brand, { text: string; bg: string; tint: string; border: string; dot: string }> = {
  kesh: { text: 'text-green-700', bg: 'bg-green-700', tint: 'bg-green-50', border: 'border-green-200', dot: 'bg-green-600' },
  derma: { text: 'text-gold-700', bg: 'bg-gold-600', tint: 'bg-gold-50', border: 'border-gold-200', dot: 'bg-gold-500' },
  both: { text: 'text-green-800', bg: 'bg-green-800', tint: 'bg-cream', border: 'border-line', dot: 'bg-gold-500' },
}

/** Rounded pill label, as in the "INCLUDED" badges of the brief. */
export function PillBadge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode
  tone?: 'neutral' | 'green' | 'gold' | 'ink' | 'danger'
  className?: string
}) {
  const tones = {
    neutral: 'bg-cream border-line text-ink',
    green: 'bg-green-50 border-green-200 text-green-800',
    gold: 'bg-gold-50 border-gold-200 text-gold-800',
    ink: 'bg-ink border-ink text-white',
    danger: 'bg-danger-50 border-danger/20 text-danger',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.16em]',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Uppercase tracked label above headings. */
export function Eyebrow({ children, brand = 'both', className }: { children: ReactNode; brand?: Brand; className?: string }) {
  const color = brand === 'derma' ? 'text-gold-700' : brand === 'kesh' ? 'text-green-700' : 'text-gold-700'
  return <p className={cn('kd-eyebrow', color, className)}>{children}</p>
}

/**
 * The logo's divider: two hairlines with a small sprout between them.
 */
export function LeafDivider({ className, tone = 'gold' }: { className?: string; tone?: 'gold' | 'green' | 'light' }) {
  const stroke = tone === 'gold' ? 'stroke-gold-500' : tone === 'green' ? 'stroke-green-600' : 'stroke-white/50'
  const fill = tone === 'gold' ? 'fill-gold-500' : tone === 'green' ? 'fill-green-600' : 'fill-white/60'
  return (
    <div className={cn('flex items-center gap-3', className)} aria-hidden>
      <span className={cn('h-px w-14 bg-current opacity-60', tone === 'gold' ? 'text-gold-500' : tone === 'green' ? 'text-green-600' : 'text-white/50')} />
      <svg viewBox="0 0 24 16" className="h-4 w-6">
        <path d="M12 15 V7" className={stroke} strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <path d="M12 8 C 9 8 6.5 6 6 2.5 C 9.5 2.5 12 4.5 12 8 Z" className={fill} />
        <path d="M12 8 C 15 8 17.5 6 18 2.5 C 14.5 2.5 12 4.5 12 8 Z" className={fill} />
      </svg>
      <span className={cn('h-px w-14 bg-current opacity-60', tone === 'gold' ? 'text-gold-500' : tone === 'green' ? 'text-green-600' : 'text-white/50')} />
    </div>
  )
}

/** Section heading: eyebrow, serif title, optional lead paragraph and divider. */
export function SectionHeading({
  eyebrow,
  title,
  lead,
  align = 'left',
  brand = 'both',
  divider = false,
  as: Tag = 'h2',
  className,
  titleClassName,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  lead?: ReactNode
  align?: 'left' | 'center'
  brand?: Brand
  divider?: boolean
  as?: 'h1' | 'h2'
  className?: string
  titleClassName?: string
}) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow && <Eyebrow brand={brand} className="mb-3">{eyebrow}</Eyebrow>}
      <Tag
        className={cn(
          'text-[2.1rem] leading-[1.08] font-medium text-green-950 sm:text-[2.6rem] md:text-5xl',
          titleClassName,
        )}
      >
        {title}
      </Tag>
      {divider && <LeafDivider className={cn('mt-5', align === 'center' && 'justify-center')} />}
      {lead && <p className="mt-4 text-[1.05rem] leading-relaxed text-muted md:text-lg">{lead}</p>}
    </div>
  )
}

/** Em-dash bullet list from the brief's cards. */
export function DashList({ items, className, tone = 'ink' }: { items: ReactNode[]; className?: string; tone?: 'ink' | 'light' }) {
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((item, i) => (
        <li key={i} className="flex gap-4 leading-snug">
          <span
            aria-hidden
            className={cn('mt-[0.7em] h-[1.5px] w-5 shrink-0', tone === 'light' ? 'bg-white/70' : 'bg-ink')}
          />
          <span className={tone === 'light' ? 'text-white/90' : 'text-ink/85'}>{item}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * The numbered card from the brief: thin serif numeral, pill badge, title, description,
 * hairline, dash list and an optional footer action.
 */
export function NumberedCard({
  number,
  badge,
  title,
  description,
  points,
  footer,
  brand = 'both',
  className,
}: {
  number?: string | number
  badge?: ReactNode
  title: ReactNode
  description?: ReactNode
  points?: ReactNode[]
  footer?: ReactNode
  brand?: Brand
  className?: string
}) {
  const n = typeof number === 'number' ? String(number).padStart(2, '0') : number
  return (
    <article
      className={cn(
        'group relative flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-paper p-7 transition-shadow duration-300 hover:shadow-lift md:p-9',
        className,
      )}
    >
      {(n || badge) && (
        <div className="mb-8 flex items-start justify-between gap-4">
          {n ? <span className={cn('kd-numeral text-5xl', brand === 'derma' ? 'text-gold-600' : 'text-subtle')}>{n}</span> : <span />}
          {badge}
        </div>
      )}
      <h3 className="text-[1.45rem] font-semibold leading-tight tracking-[-0.01em] text-ink md:text-[1.6rem]">{title}</h3>
      {description && <p className="mt-4 text-[1.02rem] leading-[1.75] text-muted">{description}</p>}
      {points && points.length > 0 && (
        <>
          <hr className="my-7 border-line" />
          <DashList items={points} />
        </>
      )}
      {footer && <div className="mt-auto pt-8">{footer}</div>}
    </article>
  )
}

/** Five-star rating with fractional fill. */
export function StarRating({ value, size = 16, label, className }: { value: number; size?: number; label?: string; className?: string }) {
  const pct = Math.max(0, Math.min(5, value)) / 5
  const star = 'M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z'
  const row = (cls: string) => (
    <span className="flex gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} viewBox="0 0 20 20" width={size} height={size} className={`shrink-0 ${cls}`} aria-hidden>
          <path d={star} />
        </svg>
      ))}
    </span>
  )
  return (
    <span role="img" aria-label={label ?? `${value} / 5`} className={cn('relative inline-flex', className)}>
      {row('fill-gold-200')}
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${pct * 100}%` }}>
        {row('fill-gold-500')}
      </span>
    </span>
  )
}

/** Full-width section with optional sub-brand tint. */
export function Section({
  children,
  tint,
  className,
  id,
  containerClassName,
}: {
  children: ReactNode
  tint?: 'kesh' | 'derma' | 'cream' | 'paper' | 'green' | 'none'
  className?: string
  id?: string
  containerClassName?: string
}) {
  const tints = {
    kesh: 'bg-green-50',
    derma: 'bg-gold-50',
    cream: 'bg-cream',
    paper: 'bg-paper',
    green: 'bg-green-900 text-white',
    none: '',
  }
  return (
    <section id={id} className={cn('py-16 md:py-24', tint && tints[tint], className)}>
      <div className={cn('kd-container', containerClassName)}>{children}</div>
    </section>
  )
}

/** Small "Sample content" marker for seeded demo items so they are never mistaken for real ones. */
export function SampleMarker({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-dashed border-gold-400 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-gold-700">
      {label}
    </span>
  )
}
