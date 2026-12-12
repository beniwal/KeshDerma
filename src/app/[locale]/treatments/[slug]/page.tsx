import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { getContentCards, listContentSlugs } from '@/lib/data/content'
import { JsonLd, medicalTherapyLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { PageHero } from '@/components/marketing/PageHero'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref } from '@/components/marketing/links'
import { CarePartners } from '@/components/marketing/CarePartners'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { getClinic } from '@/lib/settings'
import { RelatedPostsForTopic } from '@/components/blog/RelatedPostsForTopic'
import { TestimonialsSection } from '@/components/feedback/TestimonialsSection'
import { consultationServiceFor } from '@/components/content/schema'
import { contentPageMetadata, loadContentPage } from '@/components/content/load'
import {
  ClassicalPanel,
  ContentPageSkeleton,
  EnglishOnlyNotice,
  FaqSection,
  GlanceCard,
  ProcedureTimeline,
  ProseSection,
  RelatedCardsSection,
  SuitabilitySection,
  TipsAndDuration,
  TrustNote,
} from '@/components/content/sections'

type Props = PageProps<'/[locale]/treatments/[slug]'>

export async function generateStaticParams() {
  const slugs = await listContentSlugs('treatment')
  // At least one value is required with Cache Components; an unknown slug simply 404s.
  return (slugs.length ? slugs : ['shirodhara']).map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()])
  return contentPageMetadata('treatment', slug, locale)
}

export default function TreatmentPage({ params }: Props) {
  // params is URL data: it must resolve inside Suspense for instant navigation. Prerendered slugs
  // (generateStaticParams) still ship the full page as static HTML.
  return (
    <Suspense fallback={<ContentPageSkeleton />}>
      <TreatmentView params={params} />
    </Suspense>
  )
}

async function TreatmentView({ params }: { params: Props['params'] }) {
  const [{ slug }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()])
  const data = await loadContentPage('treatment', slug, locale)
  if (!data) notFound()

  const { page, body, t, contentLocale } = data
  const c = t.content
  const brand = page.brand
  const service = consultationServiceFor(brand)
  const [conditions, clinic] = await Promise.all([getContentCards(page.related_slugs, locale, 'condition'), getClinic()])
  const cardLabels = { readMore: c.card.readMore, englishOnly: c.card.englishOnly, brand: c.brand }
  const hasAbout = Boolean(body.overview?.length || body.ayurvedaView?.length)

  const jumps = [
    hasAbout && { id: 'about', label: c.nav.about },
    body.procedure?.length && { id: 'procedure', label: c.nav.procedure },
    (body.suitableFor?.length || body.notSuitableFor?.length) && { id: 'suitability', label: c.nav.suitability },
    (body.lifestyle?.length || body.duration) && { id: 'aftercare', label: c.nav.aftercare },
    conditions.length && { id: 'conditions', label: c.nav.conditions },
    body.faqs?.length && { id: 'faqs', label: c.nav.faqs },
  ].filter((j): j is { id: string; label: string } => Boolean(j))

  return (
    <>
      {data.fallback && <EnglishOnlyNotice text={dict.common.language.englishOnly} />}
      <div lang={data.fallback ? 'en' : undefined}>
        <PageHero
          locale={locale}
          brand={brand}
          homeLabel={c.home}
          breadcrumbLabel={c.breadcrumb}
          crumbs={[
            { name: c.treatments.crumb, path: '/treatments' },
            { name: page.title, path: data.path },
          ]}
          eyebrow={format(c.treatment.eyebrow, { brand: c.brand[brand] })}
          title={data.heading}
          lead={data.summary}
          actions={
            <>
              <ButtonLink href={bookHref(locale, service)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
                {c.hero.book}
              </ButtonLink>
              <ButtonLink href={data.whatsappHref} variant="light" size="lg" icon={<WhatsAppIcon size={18} className="text-[#1fa855]" />}>
                {c.hero.whatsapp}
              </ButtonLink>
            </>
          }
          aside={
            <GlanceCard
              brand={brand}
              icon={page.icon}
              label={c.hero.glance}
              brandLabel={c.brand[brand]}
              facts={[
                ...(body.alternateName && body.alternateName !== page.title ? [{ label: c.hero.alsoKnownAs, value: body.alternateName, display: true }] : []),
                ...(body.duration ? [{ label: c.hero.duration, value: body.duration }] : []),
              ]}
              jumpLabel={c.hero.onThisPage}
              jumps={jumps}
            />
          }
        />

        <ProseSection
          id="about"
          eyebrow={c.treatment.aboutEyebrow}
          title={c.treatment.aboutTitle}
          paragraphs={body.overview ?? []}
          brand={brand}
          aside={<ClassicalPanel title={c.treatment.classical} paragraphs={body.ayurvedaView ?? []} brand={brand} />}
        />

        <ProcedureTimeline id="procedure" eyebrow={c.treatment.procedureEyebrow} title={c.treatment.procedureTitle} steps={body.procedure ?? []} brand={brand} />

        <SuitabilitySection
          id="suitability"
          brand={brand}
          suitable={body.suitableFor ?? []}
          notSuitable={body.notSuitableFor ?? []}
          redFlags={body.redFlags ?? []}
          labels={{
            eyebrow: c.treatment.suitabilityEyebrow,
            title: c.treatment.suitabilityTitle,
            lead: c.treatment.suitabilityLead,
            suitableFor: c.treatment.suitableFor,
            notSuitableFor: c.treatment.notSuitableFor,
            safetyTitle: c.treatment.safetyTitle,
          }}
        />

        <TipsAndDuration
          id="aftercare"
          tint="cream"
          brand={brand}
          tipsTitle={c.treatment.aftercareTitle}
          tipsLead={c.treatment.aftercareLead}
          tips={body.lifestyle ?? []}
          durationTitle={c.treatment.durationTitle}
          duration={body.duration}
          resultsVary={c.trust.resultsVary}
        />

        {clinic.onlineOnly && (
          <Section id="where">
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-14">
              <div className="lg:col-span-6">
                <SectionHeading eyebrow={c.treatment.whereEyebrow} title={c.treatment.whereTitle} lead={c.treatment.whereLead} brand={brand} />
              </div>
              <CarePartners locale={contentLocale} t={t} clinic={clinic} show={['hospital']} className="lg:col-span-6" />
            </div>
          </Section>
        )}

        <RelatedCardsSection
          id="conditions"
          eyebrow={c.treatment.conditionsEyebrow}
          title={c.treatment.conditionsTitle}
          lead={c.treatment.conditionsLead}
          cards={conditions}
          locale={locale}
          brand={brand}
          labels={cardLabels}
        />

        <FaqSection
          id="faqs"
          eyebrow={c.faq.eyebrow}
          title={c.faq.title}
          faqs={body.faqs ?? []}
          brand={brand}
          more={c.faq.more}
          askLabel={c.faq.ask}
          askHref={data.whatsappHref}
        />

        <TrustNote disclaimer={t.common.disclaimer.short} noGuarantee={c.trust.noGuarantee} reviewed={data.reviewed} />
      </div>

      <RelatedPostsForTopic tags={[slug]} brand={brand} />
      <TestimonialsSection brand={brand} />
      <CtaBand service={service} brand={brand} title={c.cta.title} lead={c.cta.lead} bookLabel={c.cta.book} />

      <JsonLd
        data={therapyLd(
          medicalTherapyLd({ name: page.title, url: data.canonicalUrl, description: data.summary, locale: contentLocale, image: page.hero_image, modifiedAt: page.updated_at, reviewedAt: data.reviewedAt, keywords: data.keywords }),
          { alternateName: body.alternateName, contraindications: body.notSuitableFor, procedure: body.procedure },
          contentLocale,
        )}
      />
    </>
  )
}

/** Enriches the MedicalTherapy JSON-LD with the classical name, contraindications and procedure outline. */
function therapyLd(
  ld: Record<string, unknown>,
  extra: { alternateName?: string; contraindications?: string[]; procedure?: { title: string }[] },
  lang: string,
) {
  const about = ld.about as Record<string, unknown>
  return {
    ...ld,
    inLanguage: lang === 'hi' ? 'hi-IN' : 'en-IN',
    about: {
      ...about,
      medicineSystem: 'https://schema.org/Ayurvedic',
      ...(extra.alternateName ? { alternateName: extra.alternateName } : {}),
      ...(extra.contraindications?.length ? { contraindication: extra.contraindications } : {}),
      ...(extra.procedure?.length ? { howPerformed: extra.procedure.map((p) => p.title).join(' → ') } : {}),
    },
  }
}
