import { Suspense } from 'react'
import type { Metadata } from 'next'
import { MessageSquareHeart, ShieldCheck } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { pageMetadata } from '@/lib/seo/metadata'
import { JsonLd, videoObjectLd } from '@/lib/seo/jsonld'
import { getClinic } from '@/lib/settings'
import { getTestimonials } from '@/lib/data/feedback'
import { getGoogleReviews } from '@/lib/reviews/google'
import { Section } from '@/components/ui/primitives'
import { PageHero } from '@/components/marketing/PageHero'
import { ButtonLink } from '@/components/ui/Button'
import { TestimonialCard } from '@/components/feedback/TestimonialCard'
import { GoogleRatingSummary } from '@/components/feedback/GoogleRatingSummary'
import { TestimonialsBrowser, TestimonialsGrid } from '@/components/feedback/TestimonialsBrowser'
import { cardLabels, googleSlide, testimonialSlide } from '@/components/feedback/labels'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const p = t.feedback.testimonialsPage
  return pageMetadata({ locale, path: '/testimonials', title: p.metaTitle, description: p.metaDescription, keywords: p.metaKeywords })
}

export default async function TestimonialsPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [testimonials, google, clinic] = await Promise.all([getTestimonials({ locale }), getGoogleReviews(), getClinic()])
  const p = t.feedback.testimonialsPage
  const f = t.feedback
  const labels = cardLabels(t)

  const slides = testimonials.map(testimonialSlide)
  // Video testimonials get their own section; everything else goes in the filterable grid.
  const written = slides.filter((s) => !s.youtubeId)
  const videos = slides.filter((s) => s.youtubeId)
  const googleItems = (google?.reviews ?? []).filter((r) => r.text.trim()).map(googleSlide)
  const hasSamples = slides.some((s) => s.isSample)
  const reviewUrl = clinic.googleReviewUrl || null
  // Real (not sample) video testimonials, described for video search results.
  const videoLd = testimonials
    .filter((v) => v.youtubeId && !v.isSample)
    .map((v) =>
      videoObjectLd({
        id: v.youtubeId!,
        name: `${p.videoTitle}: ${v.displayName}`,
        description: v.body,
        uploadDate: v.approvedAt ?? v.createdAt,
        locale: v.locale,
      }),
    )

  const actions = (
    <>
      <ButtonLink href={href(locale, '/feedback')} icon={<MessageSquareHeart aria-hidden className="size-4" />}>
        {p.share}
      </ButtonLink>
      {reviewUrl && (
        <ButtonLink href={reviewUrl} variant="outline" arrow>
          {p.reviewOnGoogle}
        </ButtonLink>
      )}
    </>
  )

  return (
    <>
      {videoLd.length > 0 && <JsonLd data={videoLd} />}
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.testimonials, path: '/testimonials' }]}
        homeLabel={t.pages.shared.home}
        breadcrumbLabel={t.pages.shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        actions={actions}
        aside={
          google ? (
            <div className="rounded-[var(--radius-card)] border border-line bg-paper px-7 py-7 shadow-soft md:px-8">
              <p className="kd-eyebrow mb-4 text-gold-700">{p.googleTitle}</p>
              <GoogleRatingSummary rating={google.rating} total={google.total} placeUrl={google.placeUrl} locale={locale} t={f} size="lg" />
            </div>
          ) : (
            <aside className="rounded-[var(--radius-card)] border border-line bg-paper p-7 shadow-soft md:p-8">
              <p className="kd-eyebrow mb-5 flex items-center gap-2 text-gold-700">
                <ShieldCheck aria-hidden className="size-4" />
                {p.howTitle}
              </p>
              <ol className="space-y-4">
                {[p.how1, p.how2, p.how3].map((text, i) => (
                  <li key={i} className="flex gap-4">
                    <span aria-hidden className="kd-numeral w-7 shrink-0 text-2xl leading-none text-gold-600">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[0.98rem] leading-relaxed text-ink/85">{text}</span>
                  </li>
                ))}
              </ol>
            </aside>
          )
        }
      />

      {googleItems.length > 0 && google && (
        <Section tint="cream" className="py-14 md:py-20">
          <div className="mb-8 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-3xl font-medium text-green-950 md:text-4xl">{p.googleTitle}</h2>
              <p className="mt-2 text-muted">{p.googleLead}</p>
            </div>
            {google.placeUrl && (
              <a
                href={google.placeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4"
              >
                {f.source.viewOnGoogle}
              </a>
            )}
          </div>
          <div className="columns-1 gap-6 md:columns-2 lg:columns-3 [&>*]:mb-6 [&>*]:break-inside-avoid">
            {googleItems.map((item) => (
              <TestimonialCard key={item.id} item={item} labels={labels} />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {google.placeUrl ? (
              <a href={google.placeUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                {f.source.attribution}
              </a>
            ) : (
              f.source.attribution
            )}
          </p>
        </Section>
      )}

      {(written.length > 0 || videos.length === 0) && (
        <Section className="py-14 md:py-20">
          <div className="mb-8">
            <h2 className="text-3xl font-medium text-green-950 md:text-4xl">{p.patientTitle}</h2>
            <p className="mt-2 text-muted">{p.patientLead}</p>
          </div>
          {written.length > 0 ? (
            <Suspense fallback={<TestimonialsGrid items={written} labels={labels} />}>
              <TestimonialsBrowser
                items={written}
                labels={labels}
                filters={{ filterLabel: p.filterLabel, all: f.brand.all, kesh: f.brand.kesh, derma: f.brand.derma, empty: p.emptyFilter }}
              />
            </Suspense>
          ) : (
            <div className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-14 text-center">
              <p className="font-display text-2xl text-green-950">{p.emptyTitle}</p>
              <p className="mx-auto mt-3 max-w-lg text-muted">{p.empty}</p>
            </div>
          )}
          {hasSamples && <p className="mt-6 max-w-2xl text-sm text-muted">{p.sampleNote}</p>}
        </Section>
      )}

      {videos.length > 0 && (
        <Section tint="kesh" className="py-14 md:py-20">
          <div className="mb-8">
            <h2 className="text-3xl font-medium text-green-950 md:text-4xl">{p.videoTitle}</h2>
            <p className="mt-2 text-muted">{p.videoLead}</p>
          </div>
          <div className="grid items-start gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((v) => (
              <TestimonialCard key={v.id} item={v} labels={labels} />
            ))}
          </div>
        </Section>
      )}

      <Section tint="green" className="py-14 md:py-20">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-3xl font-medium text-white md:text-4xl">{p.shareTitle}</h2>
            <p className="mt-3 text-white/80">{p.shareBody}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={href(locale, '/feedback')} variant="gold">
              {p.share}
            </ButtonLink>
            {reviewUrl && (
              <ButtonLink href={reviewUrl} variant="light" arrow>
                {p.reviewOnGoogle}
              </ButtonLink>
            )}
          </div>
        </div>
      </Section>
    </>
  )
}
