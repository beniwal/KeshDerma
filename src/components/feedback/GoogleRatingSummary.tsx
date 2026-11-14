import { format, plural } from '@/i18n/translate'
import { StarRating } from '@/components/ui/primitives'
import { formatRating } from '@/lib/reviews/rating'
import { formatNumber } from '@/lib/format'
import { localeLabels, type Locale } from '@/i18n/config'
import { cn } from '@/components/ui/cn'
import type { Dictionary } from '@/i18n/dictionaries'

/**
 * Aggregate Google rating: large serif numeral, gold stars, review count and attribution link.
 * Server-safe; renders nothing without a rating.
 */
export function GoogleRatingSummary({
  rating,
  total,
  placeUrl,
  locale,
  t,
  size = 'md',
  className,
}: {
  rating: number | null
  total: number | null
  placeUrl: string | null
  locale: Locale
  t: Dictionary['feedback']
  size?: 'md' | 'lg'
  className?: string
}) {
  if (rating == null || !total) return null
  const value = formatRating(rating, localeLabels[locale].intl)
  return (
    <div className={cn('flex items-center gap-5', className)}>
      <span className={cn('kd-numeral text-green-900', size === 'lg' ? 'text-[4.5rem] md:text-[5.5rem]' : 'text-[3.4rem]')}>{value}</span>
      <div className="space-y-1.5">
        <StarRating value={rating} size={size === 'lg' ? 22 : 18} label={format(t.rating.outOf, { rating: value })} className="[&_svg]:shrink-0" />
        <p className="text-sm text-muted">{plural(t.rating.basedOn, total, { count: formatNumber(total, locale) })}</p>
        {placeUrl && (
          <a
            href={placeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950"
          >
            {t.source.viewOnGoogle}
          </a>
        )}
      </div>
    </div>
  )
}
