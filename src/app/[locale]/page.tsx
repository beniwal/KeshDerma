import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { getTurnstileSiteKey } from '@/lib/integration-settings'
import { getPrimaryDoctor, getServices } from '@/lib/data/clinic'
import { listContent } from '@/lib/data/content'
import { tx } from '@/lib/i18n-text'
import { waLink } from '@/lib/phone'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, medicalClinicLd, websiteLd } from '@/lib/seo/jsonld'
import { doctorLd } from '@/lib/seo/doctor-ld'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { HomeHero } from '@/components/home/HomeHero'
import { Pillars } from '@/components/home/Pillars'
import { ConditionsShowcase } from '@/components/home/ConditionsShowcase'
import { DoctorSpotlight } from '@/components/home/DoctorSpotlight'
import { VisitSection } from '@/components/home/VisitSection'
import { ProcessSteps } from '@/components/marketing/ProcessSteps'
import { ServiceCards } from '@/components/marketing/ServiceCards'
import { WhyAyurveda } from '@/components/marketing/WhyAyurveda'
import { FaqList } from '@/components/marketing/FaqList'
import { ResultsTeaser } from '@/components/feedback/ResultsTeaser'
import { TestimonialsSection } from '@/components/feedback/TestimonialsSection'
import { LatestPostsSection } from '@/components/blog/LatestPostsSection'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const title = withCity(t.home.meta.title, placeOf(clinic))
  return {
    ...pageMetadata({ locale, path: '/', title, description: withCity(t.home.meta.description, placeOf(clinic)), keywords: t.home.meta.keywords }),
    title: { absolute: title },
  }
}

export default async function HomePage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [clinic, site, services, doctor, conditions, turnstileSiteKey] = await Promise.all([
    getClinic(),
    getSiteSettings(),
    getServices(),
    getPrimaryDoctor(),
    listContent('condition', locale),
    getTurnstileSiteKey(),
  ])
  const shared = t.pages.shared
  const brandLabels = { kesh: t.common.brand.keshLine, derma: t.common.brand.dermaLine, both: t.common.enquiry.concernOptions.both }

  return (
    <>
      <JsonLd
        data={[
          websiteLd(locale, clinic.name),
          medicalClinicLd(clinic, locale, { knowsAbout: conditions.map((c) => c.title), hasDoctor: Boolean(doctor) }),
          ...(doctor ? [doctorLd(doctor, clinic, locale)] : []),
        ]}
      />

      <HomeHero locale={locale} t={t} clinic={clinic} site={site} />

      <Pillars locale={locale} t={t.home.pillars} />

      <ConditionsShowcase
        locale={locale}
        t={t.home.conditions}
        conditions={conditions}
        whatsappHref={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
      />

      <ProcessSteps t={shared.process} id="process" />

      <Section id="consultations">
        <SectionHeading eyebrow={t.home.services.eyebrow} title={t.home.services.title} lead={t.home.services.lead} />
        <ServiceCards services={services} locale={locale} t={shared.services} brandLabels={brandLabels} className="mt-10 md:mt-14" />
      </Section>

      <div className="border-t border-line/70 bg-paper">
        <DoctorSpotlight locale={locale} t={t} doctor={doctor} clinic={clinic} />
      </div>

      <ResultsTeaser limit={3} />

      <TestimonialsSection limit={9} />

      <WhyAyurveda t={shared.why} />

      <LatestPostsSection limit={3} />

      <Section id="faq">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-4">
            <SectionHeading eyebrow={t.home.faq.eyebrow} title={t.home.faq.title} />
            <p className="mt-5 text-[0.9rem] leading-relaxed text-muted">{t.common.disclaimer.short}</p>
          </div>
          <div className="lg:col-span-8">
            <FaqList items={t.home.faq.items} />
          </div>
        </div>
      </Section>

      <VisitSection locale={locale} t={t} clinic={clinic} site={site} source="/" turnstileSiteKey={turnstileSiteKey} />
    </>
  )
}
