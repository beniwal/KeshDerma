import Link from 'next/link'
import { ArrowRight, ArrowUpRight, Sparkles, Wind } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { contentPath, type ContentCard } from '@/lib/data/content'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { contentIcon } from '@/components/marketing/icons'
import { cn } from '@/components/ui/cn'

type Side = 'kesh' | 'derma'

const theme: Record<Side, { panel: string; head: string; icon: string; row: string; chip: string; badge: string }> = {
  kesh: {
    panel: 'border-green-200/80 bg-[linear-gradient(160deg,var(--color-green-50)_0%,var(--color-paper)_70%)]',
    head: 'text-green-800',
    icon: 'bg-green-700 text-white',
    row: 'hover:border-green-300 [&_.kd-ico]:bg-green-50 [&_.kd-ico]:text-green-700 [&_.kd-ico]:border-green-200',
    chip: 'border-green-200 bg-white text-green-900',
    badge: 'bg-green-700',
  },
  derma: {
    panel: 'border-gold-200/80 bg-[linear-gradient(160deg,var(--color-gold-50)_0%,var(--color-paper)_70%)]',
    head: 'text-gold-700',
    icon: 'bg-gold-500 text-green-950',
    row: 'hover:border-gold-300 [&_.kd-ico]:bg-gold-50 [&_.kd-ico]:text-gold-700 [&_.kd-ico]:border-gold-200',
    chip: 'border-gold-200 bg-white text-gold-800',
    badge: 'bg-gold-500',
  },
}

/**
 * Conditions grid split into hair and skin. Each condition links to its page; until condition
 * pages are published, the common concerns are listed as plain chips with a WhatsApp prompt.
 */
export function ConditionsShowcase({
  locale,
  t,
  conditions,
  whatsappHref,
}: {
  locale: Locale
  t: Dictionary['home']['conditions']
  conditions: ContentCard[]
  whatsappHref: string
}) {
  const hair = conditions.filter((c) => c.brand === 'kesh' || c.brand === 'both')
  const skin = conditions.filter((c) => c.brand === 'derma' || c.brand === 'both')
  const empty = hair.length === 0 && skin.length === 0

  return (
    <Section tint="paper" id="conditions" className="border-y border-line/70">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <SectionHeading eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
        {!empty && (
          <ButtonLink href={href(locale, '/conditions')} variant="outline" arrow className="self-start md:self-auto">
            {t.seeAll}
          </ButtonLink>
        )}
      </div>

      <div className="mt-10 grid gap-5 md:mt-14 lg:grid-cols-2 lg:gap-6">
        <Panel side="kesh" title={t.hair} items={hair} fallback={t.fallbackHair} locale={locale} />
        <Panel side="derma" title={t.skin} items={skin} fallback={t.fallbackSkin} locale={locale} />
      </div>

      {empty && (
        <p className="mt-8 flex flex-col gap-3 text-muted sm:flex-row sm:items-center">
          <span>{t.fallbackNote}</span>
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-green-800 hover:text-green-950">
            <WhatsAppIcon size={18} className="text-[#1fa855]" />
            WhatsApp
            <ArrowRight aria-hidden className="size-4" />
          </a>
        </p>
      )}
    </Section>
  )
}

function Panel({
  side,
  title,
  items,
  fallback,
  locale,
}: {
  side: Side
  title: string
  items: ContentCard[]
  fallback: string[]
  locale: Locale
}) {
  const th = theme[side]
  const HeadIcon = side === 'kesh' ? Wind : Sparkles
  return (
    <div className={cn('rounded-[var(--radius-card)] border p-5 sm:p-7', th.panel)}>
      <div className="mb-5 flex items-center gap-3">
        <span className={cn('flex size-10 items-center justify-center rounded-full', th.icon)}>
          <HeadIcon aria-hidden className="size-[18px]" strokeWidth={1.8} />
        </span>
        <h3 className={cn('kd-eyebrow text-[0.78rem]', th.head)}>{title}</h3>
      </div>
      {items.length > 0 ? (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {items.map((c) => {
            const Icon = contentIcon(c.icon)
            return (
              <li key={c.slug}>
                <Link
                  href={href(locale, contentPath('condition', c.slug))}
                  className={cn(
                    'group flex h-full items-center gap-3.5 rounded-2xl border border-line bg-white/90 p-3.5 pr-3 transition-[border-color,box-shadow] hover:shadow-soft',
                    th.row,
                  )}
                >
                  <span className="kd-ico flex size-10 shrink-0 items-center justify-center rounded-full border">
                    <Icon aria-hidden className="size-[18px]" strokeWidth={1.7} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug font-semibold text-ink">{c.title}</span>
                    {c.alternate_name && (
                      <span className={cn('mt-0.5 block truncate font-display text-[0.92rem] text-gold-700', locale === 'en' && 'italic')}>
                        {c.alternate_name}
                      </span>
                    )}
                  </span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-subtle transition-colors group-hover:text-ink" />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {fallback.map((name) => (
            <li key={name} className={cn('rounded-full border px-4 py-2 text-[0.9rem] font-medium', th.chip)}>
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
