/**
 * Search engine metadata (src/lib/seo/metadata.ts, src/lib/seo/jsonld.tsx) and the static pages'
 * titles, descriptions and keywords in src/messages:
 *  - descriptions are cut to 160 characters at a word boundary; keywords are de-duplicated
 *  - pageMetadata sends keywords, canonical and hreflang
 *  - structured data links the site, the clinic and the doctor by @id, and puts reviewedBy on a page
 *  - every static page's title fits in a search result with the " | KeshDerma Clinic" suffix
 */
import { describe, expect, it } from 'vitest'
import { DESCRIPTION_MAX, pageMetadata, parseKeywords, trimDescription, withCity } from '@/lib/seo/metadata'
import { CLINIC_ID, DOCTOR_ID, WEBSITE_ID, blogPostingLd, medicalConditionLd, physicianLd, profilePageLd, videoObjectLd, websiteLd } from '@/lib/seo/jsonld'
import { brandedTitle } from '@/components/marketing/links'
import en from '@/messages/en/pages.json'
import hi from '@/messages/hi/pages.json'
import enHome from '@/messages/en/home.json'
import hiHome from '@/messages/hi/home.json'
import enContent from '@/messages/en/content.json'
import hiContent from '@/messages/hi/content.json'
import enBlog from '@/messages/en/blog.json'
import hiBlog from '@/messages/hi/blog.json'
import enBooking from '@/messages/en/booking.json'
import hiBooking from '@/messages/hi/booking.json'
import enFeedback from '@/messages/en/feedback.json'
import hiFeedback from '@/messages/hi/feedback.json'

describe('trimDescription', () => {
  it('leaves short text alone and collapses whitespace', () => {
    expect(trimDescription('  Ayurvedic   care\nonline. ')).toBe('Ayurvedic care online.')
  })

  it('cuts long text at a word boundary with an ellipsis', () => {
    const long = 'word '.repeat(60)
    const out = trimDescription(long)
    expect(out.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    expect(out.endsWith('word…')).toBe(true)
  })
})

describe('parseKeywords', () => {
  it('splits, trims and de-duplicates across inputs, dropping {city}', () => {
    expect(parseKeywords('acne treatment,  Acne Treatment , pimples', ['pimples', 'acne in {city}', ''], null)).toEqual(['acne treatment', 'pimples'])
  })

  it('keeps at most 12', () => {
    expect(parseKeywords(Array.from({ length: 20 }, (_, i) => `k${i}`))).toHaveLength(12)
  })
})

describe('pageMetadata', () => {
  it('sends keywords, a trimmed description, canonical and hreflang', () => {
    const m = pageMetadata({ locale: 'hi', path: '/hair-care', title: 'T', description: 'x '.repeat(120), keywords: 'a, b' })
    expect(m.keywords).toEqual(['a', 'b'])
    expect((m.description ?? '').length).toBeLessThanOrEqual(DESCRIPTION_MAX)
    expect(String(m.alternates?.canonical)).toMatch(/\/hi\/hair-care$/)
    expect(Object.keys(m.alternates?.languages ?? {})).toEqual(['en-IN', 'hi-IN', 'x-default'])
  })

  it('sends no keywords tag when there are none', () => {
    expect(pageMetadata({ locale: 'en', path: '/', title: 'T', description: 'D' }).keywords).toBeUndefined()
  })
})

describe('structured data', () => {
  it('links the website, clinic and doctor by @id', () => {
    const site = websiteLd('en', 'KeshDerma Clinic')
    expect(site['@id']).toBe(WEBSITE_ID)
    expect(site.publisher).toEqual({ '@id': CLINIC_ID })
    expect(JSON.stringify(site.potentialAction)).toContain('/en/blog/search?q={search_term_string}')

    const doctor = physicianLd({ name: 'Dr. A', url: 'https://x/en/doctor', languages: ['English', 'Hindi'], registration: 'AYU-1' })
    expect(doctor['@id']).toBe(DOCTOR_ID)
    expect(doctor.worksFor).toEqual({ '@id': CLINIC_ID })
    const profile = profilePageLd({ url: 'https://x/en/doctor', locale: 'en', physician: doctor })
    expect(profile['@type']).toBe('ProfilePage')
    expect((profile.mainEntity as Record<string, unknown>)['@context']).toBeUndefined()
  })

  it('marks a doctor-reviewed condition page with lastReviewed and reviewedBy', () => {
    const ld = medicalConditionLd({ name: 'Acne', url: 'https://x/en/conditions/acne', description: 'd', reviewedAt: '2026-11-02T10:00:00.000Z', locale: 'en', keywords: ['acne'] })
    expect(ld.lastReviewed).toBe('2026-11-02')
    expect(ld.reviewedBy).toEqual({ '@id': DOCTOR_ID })
    expect(ld.inLanguage).toBe('en-IN')
    expect(medicalConditionLd({ name: 'Acne', url: 'u', description: 'd' }).reviewedBy).toBeUndefined()
  })

  it('puts reviewedBy on a MedicalWebPage, not on the BlogPosting', () => {
    const base = { title: 'T', description: 'D', url: 'https://x/en/blog/t', publishedAt: '2026-12-01', authorName: 'Dr. A', authorUrl: 'u', authorIsDoctor: true, locale: 'en' as const }
    const [posting, page] = blogPostingLd({ ...base, reviewedBy: 'Dr. A', reviewedAt: '2026-12-02' })
    expect(posting['@type']).toBe('BlogPosting')
    expect(posting.reviewedBy).toBeUndefined()
    expect(page['@type']).toBe('MedicalWebPage')
    expect(page.mainEntity).toEqual({ '@id': 'https://x/en/blog/t#article' })
    expect(blogPostingLd(base)).toHaveLength(1)
  })

  it('links the reviewer to the clinic doctor only when that doctor did the review', () => {
    const base = { title: 'T', description: 'D', url: 'https://x/en/blog/t', publishedAt: '2026-12-01', authorName: 'Dr. A', authorUrl: 'u', authorIsDoctor: true, locale: 'en' as const }
    const [, other] = blogPostingLd({ ...base, reviewedBy: 'Dr. B', reviewerIsDoctor: false })
    expect(other.reviewedBy).toEqual({ '@type': 'Person', name: 'Dr. B' })
    const [, own] = blogPostingLd({ ...base, reviewedBy: 'Dr. A', reviewerIsDoctor: true })
    expect(own.reviewedBy).toEqual({ '@type': 'Person', '@id': DOCTOR_ID, name: 'Dr. A' })
  })

  it('types the doctor as a Person as well as a Physician', () => {
    expect(physicianLd({ name: 'Dr. A', url: 'u' })['@type']).toEqual(['Person', 'Physician'])
  })

  it('describes a YouTube video', () => {
    const v = videoObjectLd({ id: 'abc123def45', name: 'Story', uploadDate: '2026-10-01', locale: 'hi' })
    expect(v.thumbnailUrl).toBe('https://i.ytimg.com/vi/abc123def45/hqdefault.jpg')
    expect(v.description).toBe('Story')
  })
})

describe('static page titles and descriptions', () => {
  const SUFFIX = ' | KeshDerma Clinic'.length
  const doctor = 'Dr. Devendra Singh'
  type Meta = { title: string; description: string; keywords: string; absolute?: boolean; city?: string | null }
  const pages = (p: typeof en, home: typeof enHome, content: typeof enContent, blog: typeof enBlog, booking: typeof enBooking, feedback: typeof enFeedback, delhi: string): Record<string, Meta> => ({
    home: { ...home.meta, absolute: true },
    about: p.about.meta,
    contact: p.contact.meta,
    doctor: { ...p.doctor.meta, title: p.doctor.meta.title.replace('{doctor}', doctor), absolute: true },
    hair: p.hair.meta,
    skin: p.skin.meta,
    tests: p.tests.meta,
    gallery: p.gallery.meta,
    conditions: { title: content.conditions.metaTitle, description: content.conditions.metaDescription, keywords: content.conditions.metaKeywords },
    treatments: { title: content.treatments.metaTitle, description: content.treatments.metaDescription, keywords: content.treatments.metaKeywords, city: delhi },
    blog: blog.meta,
    book: booking.meta,
    results: { title: feedback.resultsPage.metaTitle, description: feedback.resultsPage.metaDescription, keywords: feedback.resultsPage.metaKeywords },
    testimonials: { title: feedback.testimonialsPage.metaTitle, description: feedback.testimonialsPage.metaDescription, keywords: feedback.testimonialsPage.metaKeywords },
  })
  const sets = {
    en: pages(en, enHome, enContent, enBlog, enBooking, enFeedback, 'New Delhi'),
    hi: pages(hi, hiHome, hiContent, hiBlog, hiBooking, hiFeedback, 'नई दिल्ली'),
  }

  for (const [locale, set] of Object.entries(sets)) {
    for (const [page, m] of Object.entries(set)) {
      it(`${locale} ${page}: title ≤ 62 with the suffix, description 110–160, keywords set`, () => {
        const title = withCity(m.title, m.city ?? null)
        const shown = m.absolute || typeof brandedTitle(title) === 'object' ? title.length : title.length + SUFFIX
        expect(shown, title).toBeLessThanOrEqual(62)
        const description = withCity(m.description.replace('{doctor}', doctor), m.city ?? null)
        expect(description.length, description).toBeGreaterThanOrEqual(110)
        expect(description.length, description).toBeLessThanOrEqual(DESCRIPTION_MAX)
        expect(parseKeywords(m.keywords).length).toBeGreaterThanOrEqual(2)
      })
    }
  }
})
