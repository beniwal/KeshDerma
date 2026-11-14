import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getTestimonials } from '@/lib/data/feedback'
import { getGoogleReviews } from '@/lib/reviews/google'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { TestimonialsCarousel } from './TestimonialsCarousel'
import { GoogleRatingSummary } from './GoogleRatingSummary'
import { cardLabels, carouselLabels, googleSlide, interleaveSlides, testimonialSlide } from './labels'
import type { Slide } from './types'

/**
 * Testimonials slider for a page section: approved testimonials (featured first, filtered by
 * sub-brand) followed by Google reviews from the latest snapshot, with the Google aggregate rating
 * in the header. Renders its own <section> and container. Returns null when there is nothing to show.
 */
export async function TestimonialsSection({
  brand,
  limit = 9,
  heading = true,
}: {
  brand?: 'kesh' | 'derma' | 'both'
  limit?: number
  heading?: boolean
}) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [testimonials, google] = await Promise.all([getTestimonials({ brand, locale }), getGoogleReviews()])

  const googleSlides: Slide[] = (google?.reviews ?? []).filter((r) => r.text.trim()).map(googleSlide)
  const slides = interleaveSlides(
    testimonials.filter((x) => x.featured).map(testimonialSlide),
    testimonials.filter((x) => !x.featured).map(testimonialSlide),
    googleSlides,
  )
  const items = slides.slice(0, Math.max(1, limit))
  if (!items.length) return null

  const f = t.feedback
  const hasGoogle = items.some((s) => s.kind === 'google')

  return (
    <Section>
      {heading && (
        <div className="mb-10 flex flex-col gap-8 md:mb-12 md:flex-row md:items-end md:justify-between">
          <SectionHeading eyebrow={f.section.eyebrow} title={f.section.title} lead={f.section.lead} brand={brand ?? 'both'} />
          {google && (
            <GoogleRatingSummary
              rating={google.rating}
              total={google.total}
              placeUrl={google.placeUrl}
              locale={locale}
              t={f}
              className="shrink-0 md:pb-1"
            />
          )}
        </div>
      )}

      <TestimonialsCarousel items={items} labels={cardLabels(t)} carousel={carouselLabels(t)} />

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <ButtonLink href={href(locale, '/testimonials')} variant="outline" arrow className="self-start">
          {f.section.seeAll}
        </ButtonLink>
        {hasGoogle && google?.placeUrl && (
          <a
            href={google.placeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted underline decoration-line-strong underline-offset-2 hover:text-green-800"
          >
            {f.source.attribution}
          </a>
        )}
      </div>
    </Section>
  )
}
