import { SITE_URL } from '@/config/site'
import type { Locale } from '@/i18n/config'
import type { ClinicSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { localizedUrl } from './metadata'

type Thing = Record<string, unknown>

/** Render JSON-LD safely (escapes "<" so content cannot close the script tag). */
export function JsonLd({ data }: { data: Thing | Thing[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}

export const CLINIC_ID = `${SITE_URL}/#clinic`
export const DOCTOR_ID = `${SITE_URL}/#doctor`
export const WEBSITE_ID = `${SITE_URL}/#website`

const inLanguage = (locale: Locale) => (locale === 'hi' ? 'hi-IN' : 'en-IN')
const absolute = (src: string | null | undefined) => (src ? new URL(src, SITE_URL).href : undefined)

const dayMap: Record<string, string[]> = {
  'monday – saturday': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  'monday – friday': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  sunday: ['Sunday'],
  saturday: ['Saturday'],
}

export function medicalClinicLd(
  clinic: ClinicSettings,
  locale: Locale,
  opts: { knowsAbout?: string[]; hasDoctor?: boolean } = {},
): Thing {
  const hours = clinic.hours
    .filter((h) => h.open && h.close)
    .map((h) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: dayMap[h.days.en.toLowerCase()] ?? h.days.en,
      opens: h.open,
      closes: h.close,
    }))
  return {
    '@context': 'https://schema.org',
    '@type': ['MedicalClinic', 'MedicalBusiness'],
    '@id': CLINIC_ID,
    name: clinic.name,
    description: tx(clinic.tagline, locale),
    url: localizedUrl(locale, '/'),
    logo: `${SITE_URL}/brand/emblem-512.webp`,
    image: `${SITE_URL}/brand/logo-full.webp`,
    telephone: clinic.phone,
    email: clinic.email,
    // An online-only practice has no premises to list; it serves patients across India.
    ...(clinic.onlineOnly
      ? { areaServed: { '@type': 'Country', name: 'India' } }
      : {
          address: {
            '@type': 'PostalAddress',
            streetAddress: [clinic.address.line1, clinic.address.line2].filter(Boolean).join(', '),
            addressLocality: clinic.address.city,
            addressRegion: clinic.address.state,
            postalCode: clinic.address.pincode,
            addressCountry: clinic.address.country,
          },
          geo: { '@type': 'GeoCoordinates', latitude: clinic.geo.lat, longitude: clinic.geo.lng },
          hasMap: clinic.mapUrl,
        }),
    openingHoursSpecification: hours,
    medicalSpecialty: ['Dermatology', 'Ayurveda'],
    availableLanguage: ['English', 'Hindi'],
    slogan: tx(clinic.tagline, locale),
    ...(clinic.onlineOnly ? { priceRange: '₹₹' } : {}),
    ...(opts.knowsAbout?.length ? { knowsAbout: opts.knowsAbout } : {}),
    ...(opts.hasDoctor ? { employee: { '@id': DOCTOR_ID }, founder: { '@id': DOCTOR_ID } } : {}),
    sameAs: Object.values(clinic.social).filter(Boolean),
  }
}

/** The site itself, with the blog search as its search action (eligible for a sitelinks search box). */
export function websiteLd(locale: Locale, name: string): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: localizedUrl(locale, '/'),
    name,
    inLanguage: inLanguage(locale),
    publisher: { '@id': CLINIC_ID },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${localizedUrl(locale, '/blog/search')}?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  }
}

/** A hub page (hair care, skin care) about a group of conditions. */
export function medicalWebPageLd(opts: { name: string; url: string; description: string; locale: Locale; conditions?: string[]; keywords?: string[] }): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
    inLanguage: inLanguage(opts.locale),
    isPartOf: { '@id': WEBSITE_ID },
    specialty: 'https://schema.org/Dermatology',
    ...(opts.conditions?.length ? { about: opts.conditions.map((name) => ({ '@type': 'MedicalCondition', name })) } : {}),
    ...(opts.keywords?.length ? { keywords: opts.keywords.join(', ') } : {}),
    publisher: { '@id': CLINIC_ID },
  }
}

/** The About page, describing the clinic. */
export function aboutPageLd(opts: { name: string; url: string; description: string; locale: Locale }): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
    inLanguage: inLanguage(opts.locale),
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': CLINIC_ID },
    mainEntity: { '@id': CLINIC_ID },
  }
}

/** A YouTube video (patient testimonials, clinic videos). */
export function videoObjectLd(opts: { id: string; name: string; description?: string | null; uploadDate?: string | null; locale: Locale }): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: opts.name,
    description: opts.description || opts.name,
    thumbnailUrl: `https://i.ytimg.com/vi/${opts.id}/hqdefault.jpg`,
    contentUrl: `https://www.youtube.com/watch?v=${opts.id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${opts.id}`,
    ...(opts.uploadDate ? { uploadDate: opts.uploadDate } : {}),
    inLanguage: inLanguage(opts.locale),
    publisher: { '@id': CLINIC_ID },
  }
}

export function physicianLd(opts: {
  name: string
  url: string
  image?: string | null
  qualifications?: string[]
  description?: string
  jobTitle?: string
  languages?: string[]
  registration?: string | null
  sameAs?: string[]
}): Thing {
  return {
    '@context': 'https://schema.org',
    // schema.org files Physician under organisations; adding Person makes jobTitle, knowsLanguage and
    // hasCredential valid for the doctor as an individual.
    '@type': ['Person', 'Physician'],
    '@id': DOCTOR_ID,
    name: opts.name,
    url: opts.url,
    ...(opts.image ? { image: opts.image } : {}),
    ...(opts.description ? { description: opts.description } : {}),
    ...(opts.jobTitle ? { jobTitle: opts.jobTitle } : {}),
    ...(opts.qualifications?.length ? { hasCredential: opts.qualifications.map((q) => ({ '@type': 'EducationalOccupationalCredential', name: q })) } : {}),
    ...(opts.languages?.length ? { knowsLanguage: opts.languages } : {}),
    ...(opts.registration ? { identifier: { '@type': 'PropertyValue', propertyID: 'Medical registration', value: opts.registration } } : {}),
    ...(opts.sameAs?.length ? { sameAs: opts.sameAs } : {}),
    medicalSpecialty: ['Dermatology', 'Ayurveda'],
    worksFor: { '@id': CLINIC_ID },
  }
}

/** The doctor's profile page, with the Physician as its main entity. */
export function profilePageLd(opts: { url: string; locale: Locale; physician: Thing; modifiedAt?: string | null }): Thing {
  const physician = { ...opts.physician }
  delete physician['@context']
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: opts.url,
    inLanguage: inLanguage(opts.locale),
    isPartOf: { '@id': WEBSITE_ID },
    ...(opts.modifiedAt ? { dateModified: opts.modifiedAt } : {}),
    mainEntity: physician,
  }
}

export function breadcrumbLd(items: { name: string; url: string }[]): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  }
}

export function faqLd(faqs: { q: string; a: string }[]): Thing | null {
  if (!faqs.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }
}

/** Freshness, review and image fields shared by condition and therapy pages. */
type PageExtras = {
  locale?: Locale
  image?: string | null
  modifiedAt?: string | null
  /** Date the doctor last reviewed the page; reviewer is the clinic's doctor. */
  reviewedAt?: string | null
  keywords?: string[]
}

function pageExtras(opts: PageExtras): Thing {
  const image = absolute(opts.image)
  return {
    ...(opts.locale ? { inLanguage: inLanguage(opts.locale) } : {}),
    isPartOf: { '@id': WEBSITE_ID },
    ...(image ? { image, primaryImageOfPage: image } : {}),
    ...(opts.modifiedAt ? { dateModified: opts.modifiedAt } : {}),
    ...(opts.reviewedAt ? { lastReviewed: opts.reviewedAt.slice(0, 10), reviewedBy: { '@id': DOCTOR_ID } } : {}),
    ...(opts.keywords?.length ? { keywords: opts.keywords.join(', ') } : {}),
  }
}

export function medicalConditionLd(
  opts: {
    name: string
    url: string
    description: string
    symptoms?: string[]
    treatments?: string[]
  } & PageExtras,
): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
    ...pageExtras(opts),
    about: {
      '@type': 'MedicalCondition',
      name: opts.name,
      ...(opts.symptoms?.length
        ? { signOrSymptom: opts.symptoms.map((s) => ({ '@type': 'MedicalSignOrSymptom', name: s })) }
        : {}),
      ...(opts.treatments?.length
        ? { possibleTreatment: opts.treatments.map((t) => ({ '@type': 'MedicalTherapy', name: t })) }
        : {}),
    },
    publisher: { '@id': CLINIC_ID },
  }
}

export function medicalTherapyLd(opts: { name: string; url: string; description: string } & PageExtras): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
    ...pageExtras(opts),
    about: { '@type': 'MedicalTherapy', name: opts.name },
    publisher: { '@id': CLINIC_ID },
  }
}

export function blogPostingLd(opts: {
  title: string
  description: string
  url: string
  image?: string | null
  publishedAt: string
  modifiedAt?: string
  authorName: string
  authorUrl: string
  /** True when the clinic's doctor wrote the post (links the author to the Physician entity). */
  authorIsDoctor?: boolean
  reviewedBy?: string | null
  /** True when the clinic's doctor reviewed the post (links the reviewer to the Physician entity). */
  reviewerIsDoctor?: boolean
  reviewedAt?: string | null
  keywords?: string[]
  locale: Locale
}): Thing[] {
  const articleId = `${opts.url}#article`
  const posting: Thing = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': articleId,
    headline: opts.title,
    description: opts.description,
    mainEntityOfPage: opts.url,
    url: opts.url,
    ...(opts.image ? { image: [opts.image] } : {}),
    datePublished: opts.publishedAt,
    dateModified: opts.modifiedAt ?? opts.publishedAt,
    inLanguage: inLanguage(opts.locale),
    isPartOf: { '@id': WEBSITE_ID },
    ...(opts.keywords?.length ? { keywords: opts.keywords.join(', ') } : {}),
    author: { '@type': 'Person', ...(opts.authorIsDoctor ? { '@id': DOCTOR_ID } : {}), name: opts.authorName, url: opts.authorUrl },
    publisher: { '@id': CLINIC_ID, '@type': 'MedicalClinic', name: 'KeshDerma Clinic', logo: { '@type': 'ImageObject', url: `${SITE_URL}/brand/emblem-512.webp` } },
  }
  if (!opts.reviewedBy) return [posting]
  // reviewedBy and lastReviewed belong to a web page, not an article: a medically reviewed post also
  // gets a MedicalWebPage whose main entity is the BlogPosting above.
  return [
    posting,
    {
      '@context': 'https://schema.org',
      '@type': 'MedicalWebPage',
      url: opts.url,
      name: opts.title,
      inLanguage: inLanguage(opts.locale),
      isPartOf: { '@id': WEBSITE_ID },
      reviewedBy: { '@type': 'Person', ...(opts.reviewerIsDoctor ? { '@id': DOCTOR_ID } : {}), name: opts.reviewedBy },
      ...(opts.reviewedAt ? { lastReviewed: opts.reviewedAt.slice(0, 10) } : {}),
      mainEntity: { '@id': articleId },
    },
  ]
}
