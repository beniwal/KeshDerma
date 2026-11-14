import type { Dictionary } from '@/i18n/dictionaries'
import type { PublicTestimonial } from '@/lib/data/feedback'
import type { GoogleReview } from '@/lib/reviews/places'
import type { CardLabels, CarouselLabels, GoogleSlide, ResultLabels, Slide, TestimonialSlide } from './types'

/** Resolve the strings the feedback client components need for the current locale. */
export function cardLabels(t: Dictionary): CardLabels {
  const f = t.feedback
  return {
    google: f.source.google,
    patient: f.source.patient,
    video: f.source.video,
    sample: t.common.states.sample,
    readMore: f.section.readMore,
    readLess: f.section.readLess,
    readOnGoogle: f.source.readOnGoogle,
    outOf: f.rating.outOf,
    profile: f.source.profile,
    play: f.video.play,
    videoTitle: f.video.fallbackTitle,
    frameTitle: f.video.frameTitle,
    brand: { kesh: f.brand.kesh, derma: f.brand.derma, both: f.brand.both },
  }
}

export function carouselLabels(t: Dictionary): CarouselLabels {
  const s = t.feedback.section
  return { region: s.carouselLabel, slide: s.slideLabel, prev: s.prev, next: s.next, goTo: s.goTo }
}

export function resultLabels(t: Dictionary): ResultLabels {
  const r = t.feedback.results
  const b = t.feedback.brand
  return {
    before: r.before,
    after: r.after,
    slider: r.sliderLabel,
    sliderValue: r.sliderValue,
    weeks: r.weeks,
    duration: r.duration,
    condition: r.condition,
    consent: t.common.disclaimer.results,
    imageAlt: r.imageAlt,
    brand: { kesh: b.kesh, derma: b.derma, both: b.both },
  }
}

export function testimonialSlide(t: PublicTestimonial): TestimonialSlide {
  return {
    kind: 'testimonial',
    id: t.id,
    name: t.displayName,
    city: t.city,
    rating: t.rating,
    body: t.body,
    lang: t.locale,
    youtubeId: t.youtubeId,
    brand: t.brand,
    isSample: t.isSample,
  }
}

export function googleSlide(r: GoogleReview, index: number): GoogleSlide {
  return {
    kind: 'google',
    id: r.uri ?? `${r.author}-${r.publishTime ?? index}`,
    name: r.author,
    authorUri: r.authorUri,
    photoUri: r.photoUri,
    rating: r.rating,
    body: r.text,
    lang: r.language,
    relativeTime: r.relativeTime,
    uri: r.uri,
  }
}

/**
 * Slider order: featured testimonials first, then Google reviews and the remaining testimonials
 * alternately, so both sources stay visible whatever the slide limit.
 */
export function interleaveSlides(featured: Slide[], rest: Slide[], google: Slide[]): Slide[] {
  const out = [...featured]
  let i = 0
  let j = 0
  while (i < rest.length || j < google.length) {
    if (j < google.length) out.push(google[j++])
    if (i < rest.length) out.push(rest[i++])
  }
  return out
}
