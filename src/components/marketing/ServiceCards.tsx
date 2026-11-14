import { Clock, MapPin, Video } from 'lucide-react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { tx } from '@/lib/i18n-text'
import { formatINR } from '@/lib/format'
import type { ServiceRow } from '@/lib/data/clinic'
import { ButtonLink } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { bookHref } from './links'

const accent = {
  kesh: { dot: 'bg-green-600', bar: 'from-green-700 to-green-500', label: 'text-green-700' },
  derma: { dot: 'bg-gold-500', bar: 'from-gold-600 to-gold-400', label: 'text-gold-700' },
  both: { dot: 'bg-gold-500', bar: 'from-green-700 via-green-600 to-gold-500', label: 'text-gold-700' },
} as const

/**
 * Consultation types with duration, modes, fee and a "Book" link that preselects the service.
 * Shows a friendly note when no service is bookable online yet.
 */
export function ServiceCards({
  services,
  locale,
  t,
  brandLabels,
  columns = 3,
  className,
}: {
  services: ServiceRow[]
  locale: Locale
  t: Dictionary['pages']['shared']['services']
  brandLabels: { kesh: string; derma: string; both: string }
  columns?: 2 | 3
  className?: string
}) {
  if (!services.length) {
    return <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-8 text-center text-muted">{t.empty}</p>
  }
  return (
    <ul className={cn('grid gap-5 sm:grid-cols-2', columns === 3 ? 'lg:grid-cols-3' : 'lg:max-w-4xl', className)}>
      {services.map((s) => {
        const a = accent[s.brand]
        const name = tx(s.name, locale)
        const desc = tx(s.description, locale)
        const videoOnly = s.modes.length === 1 && s.modes[0] === 'video'
        const pay = s.fee_paise === 0 ? null : s.payment_options === 'online' ? t.payOnline : s.payment_options === 'at_clinic' ? t.payAtClinic : t.payBoth
        return (
          <li key={s.id} className="group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper transition-shadow duration-300 hover:shadow-lift">
            <span aria-hidden className={cn('h-1 w-full bg-gradient-to-r opacity-80', a.bar)} />
            <div className="flex flex-1 flex-col p-6 md:p-7">
              <div className="flex-1">
              <p className={cn('kd-eyebrow flex items-center gap-2', a.label)}>
                <span aria-hidden className={cn('size-1.5 rounded-full', a.dot)} />
                {brandLabels[s.brand]}
              </p>
              <h3 className="mt-3 text-[1.2rem] leading-snug font-semibold text-ink">{name}</h3>
              {desc && <p className="mt-2.5 text-[0.95rem] leading-relaxed text-muted">{desc}</p>}
              <ul className="mt-5 flex flex-wrap gap-2 text-[0.8rem] font-medium text-ink/75">
                <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ivory px-3 py-1">
                  <Clock aria-hidden className="size-3.5 text-subtle" />
                  {format(t.duration, { count: s.duration_min })}
                </li>
                {s.modes.includes('in_clinic') && (
                  <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ivory px-3 py-1">
                    <MapPin aria-hidden className="size-3.5 text-subtle" />
                    {t.inClinic}
                  </li>
                )}
                {s.modes.includes('video') && (
                  <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ivory px-3 py-1">
                    <Video aria-hidden className="size-3.5 text-subtle" />
                    {t.video}
                  </li>
                )}
              </ul>
              </div>
              <div className="mt-6 flex items-end justify-between gap-4 border-t border-line pt-5">
                <div>
                  <p className="text-[0.7rem] font-semibold tracking-[0.16em] text-subtle uppercase">{t.fee}</p>
                  <p className="kd-numeral mt-1 text-[2rem] text-green-950">{s.fee_paise === 0 ? t.free : formatINR(s.fee_paise, locale)}</p>
                  {pay && <p className="mt-1 text-[0.75rem] text-muted">{pay}</p>}
                </div>
                <ButtonLink
                  href={bookHref(locale, s.slug, videoOnly ? 'video' : undefined)}
                  size="sm"
                  arrow
                  className="h-10 shrink-0 px-5"
                  aria-label={`${t.book}: ${name}`}
                >
                  {t.book}
                </ButtonLink>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
