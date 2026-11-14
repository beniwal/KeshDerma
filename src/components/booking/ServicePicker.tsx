import Link from 'next/link'
import { ArrowRight, Clock, MapPin, Video, Wallet } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { format } from '@/i18n/translate'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { formatINR } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import type { ServiceRow } from '@/lib/data/clinic'

type T = Dictionary['booking']['service']

const brandText = { kesh: 'text-green-700', derma: 'text-gold-700', both: 'text-gold-700' } as const

/** Step 1: service cards with mode choice. Every choice is a plain link. */
export function ServicePicker({
  services,
  locale,
  t,
  hrefFor,
}: {
  services: ServiceRow[]
  locale: Locale
  t: T
  hrefFor: (slug: string, mode: 'in_clinic' | 'video') => string
}) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {services.map((s) => {
        const fee = s.fee_paise > 0 ? formatINR(s.fee_paise, locale) : t.free
        const modes = (['in_clinic', 'video'] as const).filter((m) => s.modes.includes(m))
        const payNote = s.fee_paise <= 0 ? null : t.pay[(s.payment_options as 'online' | 'at_clinic' | 'both') ?? 'both']
        return (
          <li
            key={s.id}
            className="group flex flex-col rounded-[var(--radius-card)] border border-line bg-paper p-5 transition-shadow duration-300 hover:shadow-lift md:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <span className={cn('kd-eyebrow', brandText[s.brand])}>{t.brand[s.brand]}</span>
              <span className="font-display text-[1.6rem] leading-none text-green-950">{fee}</span>
            </div>
            <h3 className="mt-2.5 text-[1.15rem] leading-snug font-semibold text-ink md:text-[1.2rem]">{tx(s.name, locale)}</h3>
            {s.description && <p className="mt-2 line-clamp-3 text-[0.95rem] leading-relaxed text-muted">{tx(s.description, locale)}</p>}
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium text-ink/80">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1">
                <Clock className="size-3.5 text-green-700" aria-hidden />
                {format(t.minutes, { n: s.duration_min })}
              </span>
              {modes.map((m) => (
                <span key={m} className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1">
                  {m === 'video' ? <Video className="size-3.5 text-green-700" aria-hidden /> : <MapPin className="size-3.5 text-green-700" aria-hidden />}
                  {m === 'video' ? t.video : t.inClinic}
                </span>
              ))}
              {payNote && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1">
                  <Wallet className="size-3.5 text-green-700" aria-hidden />
                  {payNote}
                </span>
              )}
            </div>
            <div className={cn('mt-auto grid gap-2 pt-5', modes.length > 1 && 'min-[440px]:grid-cols-2')}>
              {modes.map((m, i) => (
                <Link
                  key={m}
                  href={hrefFor(s.slug, m)}
                  className={cn(
                    'group/btn inline-flex h-12 items-center justify-center gap-1.5 rounded-full px-4 text-[0.95rem] font-semibold transition-colors',
                    i === 0 ? 'bg-green-700 text-white hover:bg-green-800' : 'border border-line-strong bg-white text-green-900 hover:border-green-700',
                  )}
                >
                  {modes.length === 1 ? t.choose : m === 'video' ? t.chooseVideo : t.chooseInClinic}
                  <ArrowRight className="size-4 transition-transform group-hover/btn:translate-x-0.5" aria-hidden />
                </Link>
              ))}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
