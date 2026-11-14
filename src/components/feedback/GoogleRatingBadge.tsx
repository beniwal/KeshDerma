import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { localeLabels } from '@/i18n/config'
import { format, plural } from '@/i18n/translate'
import { getGoogleReviews } from '@/lib/reviews/google'
import { getClinic } from '@/lib/settings'
import { formatRating } from '@/lib/reviews/rating'
import { formatNumber } from '@/lib/format'
import { cn } from '@/components/ui/cn'

/**
 * Compact "4.8 ★ · 212 Google reviews" chip linking to the clinic on Google Maps.
 * `light` is a white chip, `dark` a deep green chip; both read on light and dark backgrounds.
 * Renders nothing until a real Google snapshot with a rating exists.
 */
export async function GoogleRatingBadge({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const [snapshot, clinic, locale, t] = await Promise.all([getGoogleReviews(), getClinic(), getLocale(), getDictionary()])
  if (!snapshot || snapshot.rating == null || !snapshot.total) return null

  const rating = formatRating(snapshot.rating, localeLabels[locale].intl)
  const count = formatNumber(snapshot.total, locale)
  const url = snapshot.placeUrl || clinic.googleReviewUrl || null
  const f = t.feedback.rating

  const cls = cn(
    'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors',
    variant === 'dark'
      ? 'border-white/15 bg-green-950/90 text-white hover:bg-green-950'
      : 'border-line bg-paper text-ink shadow-soft hover:border-line-strong',
  )
  const inner = (
    <>
      <span className="font-semibold tabular-nums">{rating}</span>
      <svg viewBox="0 0 20 20" className="size-4 fill-gold-500" aria-hidden>
        <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z" />
      </svg>
      <span aria-hidden className={variant === 'dark' ? 'text-white/40' : 'text-subtle'}>
        ·
      </span>
      <span className={variant === 'dark' ? 'text-white/85' : 'text-muted'}>{plural(f.googleCount, snapshot.total, { count })}</span>
    </>
  )
  const aria = format(f.badgeAria, { rating, count })

  if (!url) {
    return (
      <span className={cls} role="img" aria-label={aria}>
        {inner}
      </span>
    )
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={cls} aria-label={aria}>
      {inner}
    </a>
  )
}
