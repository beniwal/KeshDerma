import { href, type Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { NumberedCard, PillBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { BotanicalSprig } from '@/components/ui/brand'

/** Kesh (hair) and Derma (skin) pillar cards linking to the two care pages. */
export function Pillars({ locale, t }: { locale: Locale; t: Dictionary['home']['pillars'] }) {
  return (
    <Section id="care">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <SectionHeading eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
      </div>
      <div className="mt-10 grid gap-5 md:mt-14 md:grid-cols-2 md:gap-6">
        <div className="relative">
          <BotanicalSprig className="absolute -top-6 right-6 z-10 h-28 rotate-[24deg] text-green-700/15" />
          <NumberedCard
            number={1}
            brand="kesh"
            className="border-t-[3px] border-t-green-700"
            badge={<PillBadge tone="green">{t.kesh.badge}</PillBadge>}
            title={t.kesh.title}
            description={t.kesh.description}
            points={t.kesh.points}
            footer={
              <ButtonLink href={href(locale, '/hair-care')} variant="outline" arrow>
                {t.kesh.cta}
              </ButtonLink>
            }
          />
        </div>
        <div className="relative">
          <BotanicalSprig className="absolute -top-6 right-6 z-10 h-28 rotate-[24deg] text-gold-500/25" />
          <NumberedCard
            number={2}
            brand="derma"
            className="border-t-[3px] border-t-gold-500"
            badge={<PillBadge tone="gold">{t.derma.badge}</PillBadge>}
            title={t.derma.title}
            description={t.derma.description}
            points={t.derma.points}
            footer={
              <ButtonLink href={href(locale, '/skin-care')} variant="outline" arrow>
                {t.derma.cta}
              </ButtonLink>
            }
          />
        </div>
      </div>
    </Section>
  )
}
