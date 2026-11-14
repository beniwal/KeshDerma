import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { contentPath, type ContentCard } from '@/lib/data/content'
import { cn } from '@/components/ui/cn'
import { ContentIcon } from './icons'

const accent = {
  kesh: { ring: 'border-green-200 bg-green-50 text-green-700', eyebrow: 'text-green-700', hover: 'hover:border-green-200', bar: 'bg-green-700' },
  derma: { ring: 'border-gold-200 bg-gold-50 text-gold-700', eyebrow: 'text-gold-700', hover: 'hover:border-gold-200', bar: 'bg-gold-500' },
  both: { ring: 'border-line bg-cream text-green-800', eyebrow: 'text-gold-700', hover: 'hover:border-line-strong', bar: 'bg-green-800' },
} as const

/**
 * Editorial card for a condition / treatment: icon medallion, sub-brand label, serif title,
 * Ayurvedic name, summary and a "Read more" affordance. The whole card is one link.
 */
export function ContentCardLink({
  card,
  locale,
  labels,
  compact = false,
  className,
}: {
  card: ContentCard
  locale: Locale
  labels: { readMore: string; brand: string; englishOnly: string }
  compact?: boolean
  className?: string
}) {
  const a = accent[card.brand]
  const foreign = card.locale !== locale
  return (
    <Link
      href={href(locale, contentPath(card.type, card.slug))}
      lang={foreign ? card.locale : undefined}
      className={cn(
        'group relative flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper transition-[box-shadow,border-color,transform] duration-300 hover:-translate-y-0.5 hover:shadow-lift focus-visible:shadow-lift',
        a.hover,
        compact ? 'p-5 md:p-6' : 'p-6 md:p-8',
        className,
      )}
    >
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100', a.bar)} />
      <div className="flex items-start justify-between gap-4">
        <span className={cn('flex shrink-0 items-center justify-center rounded-full border', a.ring, compact ? 'size-11' : 'size-12')}>
          <ContentIcon name={card.icon} className={compact ? 'size-5' : 'size-[1.35rem]'} />
        </span>
        <span className="flex flex-col items-end gap-1.5 pt-1 text-right">
          <span className={cn('kd-eyebrow', a.eyebrow)}>{labels.brand}</span>
          {foreign && (
            <span className="rounded-full border border-line px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide text-muted uppercase">
              {labels.englishOnly}
            </span>
          )}
        </span>
      </div>
      <h3 className={cn('font-display mt-6 leading-[1.1] font-medium text-green-950', compact ? 'text-[1.55rem]' : 'text-[1.75rem] md:text-[1.9rem]')}>
        {card.title}
      </h3>
      {card.alternate_name && <p className="font-display mt-1 text-[1.05rem] text-muted italic [&:lang(hi)]:not-italic">{card.alternate_name}</p>}
      {card.summary && !compact && <p className="mt-4 line-clamp-4 leading-relaxed text-muted">{card.summary}</p>}
      {card.summary && compact && <p className="mt-3 line-clamp-3 text-[0.95rem] leading-relaxed text-muted">{card.summary}</p>}
      <span className="mt-auto inline-flex items-center gap-2 pt-6 text-sm font-semibold text-green-800">
        {labels.readMore}
        <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
      </span>
    </Link>
  )
}
