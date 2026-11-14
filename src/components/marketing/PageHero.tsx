import type { ReactNode } from 'react'
import type { Locale } from '@/i18n/config'
import { BotanicalSprig } from '@/components/ui/brand'
import { LeafDivider, type Brand } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { Breadcrumbs, type Crumb } from './Breadcrumbs'

const backgrounds: Record<Brand, string> = {
  kesh: 'bg-[linear-gradient(180deg,var(--color-green-50)_0%,var(--color-ivory)_100%)]',
  derma: 'bg-[linear-gradient(180deg,var(--color-gold-50)_0%,var(--color-ivory)_100%)]',
  both: 'bg-[linear-gradient(180deg,var(--color-cream)_0%,var(--color-ivory)_100%)]',
}

const eyebrowColor: Record<Brand, string> = {
  kesh: 'text-green-700',
  derma: 'text-gold-700',
  both: 'text-gold-700',
}

/**
 * Inner-page hero: breadcrumbs, eyebrow, serif title, leaf divider, lead and actions,
 * with an optional aside (composition or summary card) on wide screens.
 */
export function PageHero({
  locale,
  crumbs,
  homeLabel,
  breadcrumbLabel,
  eyebrow,
  title,
  lead,
  brand = 'both',
  actions,
  aside,
  compact = false,
}: {
  locale: Locale
  crumbs: Crumb[]
  homeLabel: string
  breadcrumbLabel: string
  eyebrow?: ReactNode
  title: ReactNode
  lead?: ReactNode
  brand?: Brand
  actions?: ReactNode
  aside?: ReactNode
  compact?: boolean
}) {
  const sprig = brand === 'derma' ? 'text-gold-500/15' : 'text-green-700/10'
  return (
    <section className={cn('relative overflow-hidden border-b border-line/70', backgrounds[brand])}>
      <BotanicalSprig className={cn('absolute -right-10 -bottom-16 hidden h-[26rem] rotate-12 md:block', sprig)} />
      <BotanicalSprig className={cn('absolute -top-24 -left-16 h-64 -rotate-[150deg] opacity-60', sprig)} />
      <div className={cn('kd-container relative', compact ? 'pt-6 pb-12 md:pb-16' : 'pt-6 pb-14 md:pb-20')}>
        <Breadcrumbs locale={locale} items={crumbs} homeLabel={homeLabel} label={breadcrumbLabel} />
        <div className={cn('grid items-center gap-10 md:gap-12', aside ? 'mt-8 md:mt-12 lg:grid-cols-12' : 'mt-8 md:mt-12')}>
          <div className={cn(aside ? 'lg:col-span-7' : 'max-w-3xl')}>
            {eyebrow && <p className={cn('kd-eyebrow mb-4', eyebrowColor[brand])}>{eyebrow}</p>}
            <h1 className="text-[2.35rem] leading-[1.06] font-medium text-green-950 sm:text-5xl md:text-[3.5rem]">{title}</h1>
            <LeafDivider className="mt-6" tone={brand === 'kesh' ? 'green' : 'gold'} />
            {lead && <p className="mt-5 max-w-2xl text-[1.05rem] leading-relaxed text-muted md:text-lg">{lead}</p>}
            {actions && <div className="mt-8 flex flex-wrap gap-3">{actions}</div>}
          </div>
          {aside && <div className="lg:col-span-5">{aside}</div>}
        </div>
      </div>
    </section>
  )
}
