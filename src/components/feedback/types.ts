/** Serializable shapes passed from server components to the feedback client components. */

export type BrandKey = 'kesh' | 'derma' | 'both'

export type TestimonialSlide = {
  kind: 'testimonial'
  id: string
  name: string
  city: string | null
  rating: number | null
  body: string | null
  /** Language the patient wrote in (sets the Devanagari face for Hindi quotes). */
  lang: 'en' | 'hi'
  youtubeId: string | null
  brand: BrandKey
  isSample: boolean
}

export type GoogleSlide = {
  kind: 'google'
  id: string
  name: string
  authorUri: string | null
  photoUri: string | null
  rating: number
  body: string
  lang: string | null
  relativeTime: string
  uri: string | null
}

export type Slide = TestimonialSlide | GoogleSlide

/** Strings the cards need, resolved on the server for the current locale. */
export type CardLabels = {
  google: string
  patient: string
  video: string
  sample: string
  readMore: string
  readLess: string
  readOnGoogle: string
  /** "{rating} out of 5" */
  outOf: string
  /** "{name} on Google" */
  profile: string
  /** "Play video: {title}" */
  play: string
  /** "Video testimonial from {name}" */
  videoTitle: string
  /** "Video testimonial from {name} (YouTube)" */
  frameTitle: string
  brand: Record<BrandKey, string>
}

export type CarouselLabels = {
  region: string
  /** "{n} of {total}" */
  slide: string
  prev: string
  next: string
  /** "Show testimonial {n}" */
  goTo: string
}

export type ResultCardData = {
  id: string
  brand: BrandKey
  title: string
  summary: string | null
  durationWeeks: number | null
  beforeUrl: string
  afterUrl: string
  condition: { slug: string; title: string; href: string } | null
}

export type ResultLabels = {
  before: string
  after: string
  slider: string
  /** "{percent}% showing after" */
  sliderValue: string
  /** "{count} week|{count} weeks" */
  weeks: string
  duration: string
  condition: string
  consent: string
  /** "{title}: {label} photo" */
  imageAlt: string
  brand: Record<BrandKey, string>
}
