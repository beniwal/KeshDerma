import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { getContentCards, listContentSlugs } from '@/lib/data/content'
import { JsonLd, medicalConditionLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { PageHero } from '@/components/marketing/PageHero'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref } from '@/components/marketing/links'
import { RelatedPostsForTopic } from '@/components/blog/RelatedPostsForTopic'
import { TestimonialsSection } from '@/components/feedback/TestimonialsSection'
import { consultationServiceFor, selfColumnIndex } from '@/components/content/schema'
import { contentPageMetadata, loadContentPage } from '@/components/content/load'
import {
  AyurvedaBand,
  ComparisonSection,
  ContentPageSkeleton,
  EnglishOnlyNotice,
  FaqSection,
  GlanceCard,
  ProseSection,
  RelatedCardsSection,
  RelatedChips,
  SignsSection,
  StepsGrid,
  TipsAndDuration,
  TrustNote,
} from '@/components/content/sections'

type Props = PageProps<'/[locale]/conditions/[slug]'>

export async function generateStaticParams() {
  const slugs = await listContentSlugs('condition')
  // At least one value is required with Cache Components; an unknown slug simply 404s.
  return (slugs.length ? slugs : ['hair-fall']).map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()])
  return contentPageMetadata('condition', slug, locale)
}

export default function ConditionPage({ params }: Props) {
  // params is URL data: it must resolve inside Suspense for instant navigation. Prerendered slugs
  // (generateStaticParams) still ship the full page as static HTML.
  return (
    <Suspense fallback={<ContentPageSkeleton />}>
      <ConditionView params={params} />
    </Suspense>
  )
}

async function ConditionView({ params }: { params: Props['params'] }) {
  const [{ slug }, locale, dict] = await Promise.all([params, getLocale(), getDictionary()])
  const data = await loadContentPage('condition', slug, locale)
  if (!data) notFound()

  const { page, body, t, contentLocale } = data
  const c = t.content
  const brand = page.brand
  const service = consultationServiceFor(brand)
  const [therapies, relatedConditions] = await Promise.all([
    getContentCards(page.related_slugs, locale, 'treatment'),
    getContentCards(page.related_slugs.filter((s) => s !== slug), locale, 'condition'),
  ])
  const cardLabels = { readMore: c.card.readMore, englishOnly: c.card.englishOnly, brand: c.brand }

  const jumps = [
    body.overview?.length && { id: 'overview', label: c.nav.overview },
    (body.symptoms?.length || body.causes?.length) && { id: 'signs', label: c.nav.signs },
    body.ayurvedaView?.length && { id: 'ayurveda', label: c.nav.ayurveda },
    body.comparison && { id: 'compare', label: c.nav.compare },
    body.approach?.length && { id: 'approach', label: c.nav.approach },
    therapies.length && { id: 'therapies', label: c.nav.therapies },
    (body.lifestyle?.length || body.duration) && { id: 'lifestyle', label: c.nav.lifestyle },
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
            { name: c.conditions.crumb, path: '/conditions' },
            { name: page.title, path: data.path },
          ]}
          eyebrow={format(c.condition.eyebrow, { brand: c.brand[brand] })}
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
                ...(body.alternateName ? [{ label: c.hero.ayurvedicName, value: body.alternateName, display: true }] : []),
                { label: c.hero.consult, value: c.hero.consultModes },
              ]}
              jumpLabel={c.hero.onThisPage}
              jumps={jumps}
            />
          }
        />

        <ProseSection id="overview" eyebrow={c.condition.overviewEyebrow} title={c.condition.overviewTitle} paragraphs={body.overview ?? []} brand={brand} />

        <SignsSection
          id="signs"
          eyebrow={c.condition.signsEyebrow}
          title={c.condition.signsTitle}
          brand={brand}
          symptoms={body.symptoms ?? []}
          causes={body.causes ?? []}
          redFlags={body.redFlags ?? []}
          labels={{
            symptoms: c.condition.symptoms,
            causes: c.condition.causes,
            redFlagsTitle: c.condition.redFlagsTitle,
            redFlagsLead: c.condition.redFlagsLead,
          }}
        />

        <AyurvedaBand id="ayurveda" eyebrow={c.condition.ayurvedaEyebrow} title={c.condition.ayurvedaTitle} name={body.alternateName} paragraphs={body.ayurvedaView ?? []} />

        {body.comparison && (
          <ComparisonSection
            id="compare"
            comparison={body.comparison}
            highlight={selfColumnIndex(page.title, body.comparison.columns)}
            brand={brand}
            labels={{ eyebrow: c.condition.compareEyebrow, thisPage: c.condition.thisPage, note: c.condition.compareNote }}
          />
        )}

        <StepsGrid id="approach" eyebrow={c.condition.approachEyebrow} title={c.condition.approachTitle} lead={c.condition.approachLead} steps={body.approach ?? []} brand={brand} />

        <RelatedCardsSection
          id="therapies"
          tint="cream"
          eyebrow={c.condition.therapiesEyebrow}
          title={c.condition.therapiesTitle}
          lead={c.condition.therapiesLead}
          cards={therapies}
          locale={locale}
          brand={brand}
          labels={cardLabels}
          footer={<RelatedChips label={c.condition.relatedConditions} cards={relatedConditions} locale={locale} />}
        />
        {!therapies.length && relatedConditions.length > 0 && (
          <div className="kd-container pb-4">
            <RelatedChips label={c.condition.relatedConditions} cards={relatedConditions} locale={locale} />
          </div>
        )}

        <TipsAndDuration
          id="lifestyle"
          brand={brand}
          tipsTitle={c.condition.lifestyleTitle}
          tipsLead={c.condition.lifestyleLead}
          tips={body.lifestyle ?? []}
          durationTitle={c.condition.durationTitle}
          duration={body.duration}
          resultsVary={c.trust.resultsVary}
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
        data={withAlternateName(
          medicalConditionLd({
            name: page.title,
            url: data.canonicalUrl,
            description: data.summary,
            symptoms: body.symptoms,
            treatments: therapies.map((th) => th.title),
            locale: contentLocale, image: page.hero_image, modifiedAt: page.updated_at, reviewedAt: data.reviewedAt, keywords: data.keywords,
          }),
          body.alternateName,
          contentLocale,
        )}
      />
    </>
  )
}

/** Adds the Ayurvedic name and language to the MedicalCondition JSON-LD. */
function withAlternateName(ld: Record<string, unknown>, alternateName: string | undefined, lang: string) {
  const about = ld.about as Record<string, unknown>
  return { ...ld, inLanguage: lang === 'hi' ? 'hi-IN' : 'en-IN', about: alternateName ? { ...about, alternateName } : about }
}
