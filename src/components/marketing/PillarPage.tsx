import { CalendarDays, Eye } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { getServices } from '@/lib/data/clinic'
import { listContent } from '@/lib/data/content'
import { tx } from '@/lib/i18n-text'
import { waLink } from '@/lib/phone'
import { localizedUrl, parseKeywords, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, medicalWebPageLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { DashList, Section, SectionHeading } from '@/components/ui/primitives'
import { BotanicalSprig, Emblem } from '@/components/ui/brand'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { ResultsTeaser } from '@/components/feedback/ResultsTeaser'
import { TestimonialsSection } from '@/components/feedback/TestimonialsSection'
import { LatestPostsSection } from '@/components/blog/LatestPostsSection'
import { PageHero } from './PageHero'
import { ContentCardGrid } from './ContentCardGrid'
import { ServiceCards } from './ServiceCards'
import { ProcessSteps } from './ProcessSteps'
import { FaqList } from './FaqList'
import { CtaBand } from './CtaBand'
import { bookHref } from './links'

type PillarBrand = 'kesh' | 'derma'

const config = {
  kesh: { path: '/hair-care', service: 'hair-consultation' },
  derma: { path: '/skin-care', service: 'skin-consultation' },
} as const

const theme = {
  kesh: {
    accent: 'text-green-700',
    card: 'border-green-200',
    num: 'text-green-700 border-green-200 bg-white',
    panel: 'bg-green-50',
    sprig: 'text-green-700/10',
  },
  derma: {
    accent: 'text-gold-700',
    card: 'border-gold-200',
    num: 'text-gold-700 border-gold-200 bg-white',
    panel: 'bg-gold-50',
    sprig: 'text-gold-500/20',
  },
} as const

/**
 * The Kesh (hair) and Derma (skin) care pages share one layout: hero with "what we look at",
 * conditions and therapies of that line, approach, consultations with fees, process, results,
 * stories, FAQs and a closing call to action. Green for Kesh, gold for Derma.
 */
export async function PillarPage({ brand }: { brand: PillarBrand }) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [clinic, site, allServices, conditions, treatments] = await Promise.all([
    getClinic(),
    getSiteSettings(),
    getServices(),
    listContent('condition', locale, brand),
    listContent('treatment', locale, brand),
  ])
  const p = brand === 'kesh' ? t.pages.hair : t.pages.skin
  const c = config[brand]
  const th = theme[brand]
  const shared = t.pages.shared
  const services = allServices.filter((s) => s.brand === brand || s.brand === 'both')
  const fallbackConditions = brand === 'kesh' ? t.home.conditions.fallbackHair : t.home.conditions.fallbackSkin
  const navLabel = brand === 'kesh' ? t.common.nav.hairCare : t.common.nav.skinCare
  const brandLabels = { kesh: t.common.brand.keshLine, derma: t.common.brand.dermaLine, both: t.common.enquiry.concernOptions.both }

  return (
    <>
      <JsonLd
        data={medicalWebPageLd({
          name: withCity(p.meta.title, placeOf(clinic)),
          url: localizedUrl(locale, c.path),
          description: withCity(p.meta.description, placeOf(clinic)),
          locale,
          conditions: conditions.map((x) => x.title),
          keywords: parseKeywords(p.meta.keywords),
        })}
      />
      <PageHero
        locale={locale}
        crumbs={[{ name: navLabel, path: c.path }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        brand={brand}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        actions={
          <>
            <ButtonLink href={bookHref(locale, c.service)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
              {p.book}
            </ButtonLink>
            <ButtonLink
              href={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
              variant="light"
              size="lg"
              icon={<WhatsAppIcon size={19} className="text-[#1fa855]" />}
            >
              {shared.cta.whatsapp}
            </ButtonLink>
          </>
        }
        aside={
          <div className={cn('relative overflow-hidden rounded-[var(--radius-card)] border bg-paper p-7 shadow-soft md:p-8', th.card)}>
            <BotanicalSprig className={cn('absolute -right-8 -bottom-12 h-56 rotate-12', th.sprig)} />
            <div className="relative flex items-center justify-between gap-4">
              <p className={cn('kd-eyebrow flex items-center gap-2', th.accent)}>
                <Eye aria-hidden className="size-4" />
                {p.glanceTitle}
              </p>
              <Emblem size={40} />
            </div>
            <hr className="relative my-6 border-line" />
            <DashList items={p.glance} className="relative" />
          </div>
        }
      />

      <Section id="conditions">
        <SectionHeading eyebrow={t.home.conditions.eyebrow} title={p.conditionsTitle} lead={p.conditionsLead} brand={brand} />
        {conditions.length > 0 ? (
          <ContentCardGrid items={conditions} locale={locale} learnMore={shared.learnMore} className="mt-10 md:mt-12" />
        ) : (
          <ul className="mt-10 flex flex-wrap gap-2.5">
            {fallbackConditions.map((name) => (
              <li key={name} className={cn('rounded-full border bg-paper px-4 py-2 font-medium text-ink', th.card)}>
                {name}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section tint={brand} id="approach" className="relative overflow-hidden">
        <BotanicalSprig className={cn('absolute -top-16 -right-10 hidden h-[26rem] rotate-[30deg] md:block', th.sprig)} />
        <div className="relative grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <SectionHeading title={p.approachTitle} brand={brand} divider />
          </div>
          <ol className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {p.approach.map((step, i) => (
              <li key={step} className="flex gap-4 rounded-[var(--radius-card)] border border-line bg-paper p-5 md:p-6">
                <span className={cn('kd-numeral flex size-11 shrink-0 items-center justify-center rounded-full border text-xl', th.num)}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="pt-2 leading-snug font-medium text-ink">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section id="therapies">
        <SectionHeading title={p.treatmentsTitle} lead={p.treatmentsLead} brand={brand} />
        {treatments.length > 0 ? (
          <ContentCardGrid items={treatments} locale={locale} learnMore={shared.learnMore} className="mt-10 md:mt-12" />
        ) : (
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {p.fallbackTreatments.map((tr) => (
              <li key={tr.title} className="rounded-[var(--radius-card)] border border-line bg-paper p-6">
                <h3 className="text-[1.1rem] font-semibold text-ink">{tr.title}</h3>
                <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{tr.text}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="consultations" tint="paper" className="border-y border-line/70">
        <SectionHeading eyebrow={t.home.services.eyebrow} title={p.servicesTitle} lead={p.servicesLead} brand={brand} />
        <ServiceCards services={services} locale={locale} t={shared.services} brandLabels={brandLabels} className="mt-10 md:mt-12" />
      </Section>

      <ProcessSteps t={shared.process} brand={brand} tint="none" id="process" />

      <ResultsTeaser brand={brand} limit={3} />

      <TestimonialsSection brand={brand} limit={6} />

      <LatestPostsSection limit={3} />

      <Section id="faq" tint="cream">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <SectionHeading eyebrow={shared.faqEyebrow} title={shared.faqTitle} brand={brand} />
            <p className="mt-5 text-[0.9rem] leading-relaxed text-muted">{t.common.disclaimer.short}</p>
          </div>
          <div className="lg:col-span-8">
            <FaqList items={p.faqs} />
          </div>
        </div>
      </Section>

      <CtaBand service={c.service} brand={brand} bookLabel={p.book} />
    </>
  )
}
