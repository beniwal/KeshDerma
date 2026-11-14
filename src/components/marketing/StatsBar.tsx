import { cn } from '@/components/ui/cn'

export type Stat = { value: string; label: string }

/** Credibility numbers in thin serif numerals, divided by hairlines (grid gap over a line colour). */
export function StatsBar({ items, tone = 'light', className }: { items: Stat[]; tone?: 'light' | 'dark'; className?: string }) {
  if (!items.length) return null
  const dark = tone === 'dark'
  const odd = items.length % 2 === 1
  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border',
        items.length === 3 && 'md:grid-cols-3',
        items.length >= 4 && 'md:grid-cols-4',
        dark ? 'border-white/10 bg-white/10' : 'border-line bg-line',
        className,
      )}
    >
      {items.map((s, i) => (
        <div
          key={s.label}
          className={cn(
            'flex flex-col-reverse gap-1.5 px-5 py-6 md:px-7 md:py-7',
            dark ? 'bg-green-950' : 'bg-paper',
            odd && i === items.length - 1 && 'col-span-2 md:col-span-1',
          )}
        >
          <dt className={cn('text-[0.82rem] leading-snug font-medium', dark ? 'text-white/70' : 'text-muted')}>{s.label}</dt>
          <dd className={cn('kd-numeral text-[2.5rem] md:text-[3rem]', dark ? 'text-gold-400' : 'text-green-900')}>{s.value}</dd>
        </div>
      ))}
    </dl>
  )
}
