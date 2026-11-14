import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { contentPath, type ContentCard } from '@/lib/data/content'
import { cn } from '@/components/ui/cn'
import { contentIcon } from './icons'

const tone = {
  kesh: { icon: 'bg-green-50 text-green-700 border-green-200', hover: 'hover:border-green-300', arrow: 'group-hover:bg-green-700' },
  derma: { icon: 'bg-gold-50 text-gold-700 border-gold-200', hover: 'hover:border-gold-300', arrow: 'group-hover:bg-gold-600' },
  both: { icon: 'bg-cream text-green-800 border-line', hover: 'hover:border-line-strong', arrow: 'group-hover:bg-green-800' },
} as const

/** Linked cards for condition or treatment pages (icon, title, summary). */
export function ContentCardGrid({
  items,
  locale,
  learnMore,
  className,
  columns,
}: {
  items: ContentCard[]
  locale: Locale
  learnMore: string
  className?: string
  columns?: 2 | 3 | 4
}) {
  // Avoid a lone card on the last row: 4 or 8 items sit best in four columns.
  const n = items.length
  const auto: 2 | 3 | 4 = n <= 2 ? 2 : n % 4 === 0 && n % 3 !== 0 ? 4 : 3
  const cols = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[columns ?? auto]
  return (
    <ul className={cn('grid gap-4 md:gap-5', cols, className)}>
      {items.map((c) => {
        const Icon = contentIcon(c.icon)
        const tn = tone[c.brand]
        return (
          <li key={c.slug}>
            <Link
              href={href(locale, contentPath(c.type, c.slug))}
              className={cn(
                'group flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-paper p-6 transition-[border-color,box-shadow] duration-300 hover:shadow-soft',
                tn.hover,
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <span className={cn('flex size-12 items-center justify-center rounded-full border', tn.icon)}>
                  <Icon aria-hidden className="size-5" strokeWidth={1.6} />
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-9 items-center justify-center rounded-full border border-line text-ink/60 transition-colors group-hover:border-transparent group-hover:text-white',
                    tn.arrow,
                  )}
                >
                  <ArrowUpRight className="size-4" />
                </span>
              </div>
              <h3 className="mt-5 text-[1.15rem] leading-snug font-semibold text-ink">{c.title}</h3>
              {c.alternate_name && (
                <p className={cn('mt-0.5 font-display text-[1rem] text-gold-700', locale === 'en' && 'italic')}>{c.alternate_name}</p>
              )}
              {c.summary && <p className="mt-2 line-clamp-3 text-[0.95rem] leading-relaxed text-muted">{c.summary}</p>}
              <span className="mt-auto pt-5 text-sm font-semibold text-green-800">
                {learnMore}
                <span className="sr-only">: {c.title}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
