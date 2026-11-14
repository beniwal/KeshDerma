import { Award, CalendarDays, Stethoscope, Users } from 'lucide-react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import type { ClinicSettings, SiteSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { formatNumber } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { ButtonLink } from '@/components/ui/Button'
import { LeafDivider, PillBadge } from '@/components/ui/primitives'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { GoogleRatingBadge } from '@/components/feedback/GoogleRatingBadge'
import { cn } from '@/components/ui/cn'
import { bookHref } from '@/components/marketing/links'
import { HeroComposition } from './HeroComposition'

export function HomeHero({
  locale,
  t,
  clinic,
  site,
}: {
  locale: Locale
  t: Dictionary
  clinic: ClinicSettings
  site: SiteSettings
}) {
  const h = t.home.hero
  const chips = [
    clinic.stats.years > 0 && { icon: Award, text: format(h.years, { count: formatNumber(clinic.stats.years, locale) }) },
    clinic.stats.patients > 0 && { icon: Users, text: format(h.patients, { count: formatNumber(clinic.stats.patients, locale) }) },
    { icon: Stethoscope, text: h.doctorLed },
  ].filter(Boolean) as { icon: typeof Award; text: string }[]

  return (
    <section className="relative overflow-hidden border-b border-line/70 bg-[linear-gradient(180deg,var(--color-paper)_0%,var(--color-ivory)_70%)]">
      <div aria-hidden className="pointer-events-none absolute -top-48 -left-40 size-[36rem] rounded-full bg-green-100/60 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute top-1/3 -right-48 size-[34rem] rounded-full bg-gold-100/70 blur-3xl" />
      <div className="kd-container relative grid items-center gap-12 pt-10 pb-16 sm:pt-14 md:pb-24 lg:grid-cols-12 lg:gap-8 lg:pt-20">
        <div className="lg:col-span-7">
          <PillBadge tone="green" className="bg-white/80">
            <span aria-hidden className="size-1.5 rounded-full bg-gold-500" />
            {h.badge}
          </PillBadge>
          <h1 className="mt-6 text-[2.7rem] leading-[1.02] font-medium tracking-[-0.015em] text-green-950 sm:text-[3.6rem] lg:text-[4.35rem]">
            <span className="block text-balance">{h.titleLead}</span>
            <span className={cn('block text-green-700', locale === 'en' && 'font-normal italic')}>{h.titleAccent}</span>
          </h1>
          <p lang="hi" className="mt-5 font-[family-name:var(--font-deva-display)] text-[1.2rem] leading-snug text-gold-700 md:text-[1.35rem]">
            {t.common.brand.taglineHi}
          </p>
          <LeafDivider className="mt-5" />
          <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-muted md:text-lg">{h.lead}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <ButtonLink href={bookHref(locale)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
              {h.book}
            </ButtonLink>
            <ButtonLink
              href={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
              variant="light"
              size="lg"
              icon={<WhatsAppIcon size={19} className="text-[#1fa855]" />}
            >
              {h.whatsapp}
            </ButtonLink>
          </div>
          <ul className="mt-8 flex flex-wrap items-center gap-2.5">
            {chips.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-white/80 px-3.5 text-[0.85rem] font-medium text-ink/80 backdrop-blur"
              >
                <Icon aria-hidden className="size-4 text-gold-700" strokeWidth={1.8} />
                {text}
              </li>
            ))}
            <li className="empty:hidden">
              <GoogleRatingBadge />
            </li>
          </ul>
        </div>
        <div className="lg:col-span-5">
          <HeroComposition
            ringText={h.ringText}
            keshLabel={h.keshCard}
            dermaLabel={h.dermaCard}
            keshSub={t.common.brand.kesh}
            dermaSub={t.common.brand.derma}
            doshas={h.doshas}
          />
        </div>
      </div>
    </section>
  )
}
