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

const CLINIC_ID = `${SITE_URL}/#clinic`

const dayMap: Record<string, string[]> = {
  'monday – saturday': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  'monday – friday': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  sunday: ['Sunday'],
  saturday: ['Saturday'],
}

export function medicalClinicLd(clinic: ClinicSettings, locale: Locale): Thing {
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
    sameAs: Object.values(clinic.social).filter(Boolean),
  }
}

export function physicianLd(opts: {
  name: string
  url: string
  image?: string | null
  qualifications?: string[]
  description?: string
}): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'Physician',
    name: opts.name,
    url: opts.url,
    ...(opts.image ? { image: opts.image } : {}),
    ...(opts.description ? { description: opts.description } : {}),
    ...(opts.qualifications?.length ? { hasCredential: opts.qualifications.map((q) => ({ '@type': 'EducationalOccupationalCredential', name: q })) } : {}),
    medicalSpecialty: ['Dermatology', 'Ayurveda'],
    worksFor: { '@id': CLINIC_ID },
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

export function medicalConditionLd(opts: {
  name: string
  url: string
  description: string
  symptoms?: string[]
  treatments?: string[]
}): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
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

export function medicalTherapyLd(opts: { name: string; url: string; description: string }): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    url: opts.url,
    name: opts.name,
    description: opts.description,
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
  reviewedBy?: string | null
  locale: Locale
}): Thing {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: opts.title,
    description: opts.description,
    mainEntityOfPage: opts.url,
    url: opts.url,
    ...(opts.image ? { image: [opts.image] } : {}),
    datePublished: opts.publishedAt,
    dateModified: opts.modifiedAt ?? opts.publishedAt,
    inLanguage: opts.locale === 'hi' ? 'hi-IN' : 'en-IN',
    author: { '@type': 'Person', name: opts.authorName, url: opts.authorUrl },
    ...(opts.reviewedBy ? { reviewedBy: { '@type': 'Person', name: opts.reviewedBy } } : {}),
    publisher: { '@id': CLINIC_ID, '@type': 'MedicalClinic', name: 'KeshDerma Clinic', logo: { '@type': 'ImageObject', url: `${SITE_URL}/brand/emblem-512.webp` } },
  }
}
