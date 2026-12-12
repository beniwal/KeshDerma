import 'server-only'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { dictionaryFor } from '@/i18n/dictionaries'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { getContentPage, contentPath, type PageType } from '@/lib/data/content'
import { getDoctorById } from '@/lib/data/clinic'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { localizedUrl, pageMetadata, parseKeywords, placeOf, withCity } from '@/lib/seo/metadata'
import { normalizeBody } from './schema'

/**
 * Everything a condition / treatment template needs, read from cached functions only
 * (content page, clinic settings, doctors), so the route stays fully prerenderable.
 */
export async function loadContentPage(type: PageType, slug: string, locale: Locale) {
  const [res, clinic, site] = await Promise.all([getContentPage(type, slug, locale), getClinic(), getSiteSettings()])
  if (!res) return null
  const { page, fallback, available } = res
  // A Hindi URL showing English copy uses English labels too, so the content area reads in one language.
  const contentLocale: Locale = fallback ? 'en' : locale
  const city = placeOf(clinic, type === 'treatment' ? 'therapy' : 'consult', contentLocale)
  const t = await dictionaryFor(contentLocale)
  const path = contentPath(type, slug)
  const title = page.title
  const heading = withCity(page.headline || page.title, city)
  const reviewer = !page.needs_review && page.reviewed_at ? await getDoctorById(page.reviewed_by) : null
  const reviewed = reviewer && page.reviewed_at
    ? format(t.content.trust.reviewedBy, { name: tx(reviewer.name, contentLocale), date: formatDate(page.reviewed_at, 'dateLong', contentLocale) })
    : null
  const waText = `${tx(site.whatsappMessage, locale)}\n${format(t.content.hero.waTopic, { title })}`
  return {
    page,
    body: normalizeBody(page.body),
    fallback,
    available,
    contentLocale,
    t,
    city,
    path,
    title,
    heading,
    summary: page.summary ? withCity(page.summary, city) : '',
    canonicalUrl: localizedUrl(fallback ? 'en' : locale, path),
    whatsappHref: waLink(clinic.whatsapp, waText),
    reviewed,
    /** The date the doctor reviewed the page, for structured data (null while it awaits review). */
    reviewedAt: !page.needs_review && page.reviewed_at ? page.reviewed_at : null,
    keywords: contentKeywords(page, contentLocale, type === 'treatment' ? city : null),
  }
}

/**
 * Search phrases for a condition or therapy page: the ones staff entered, else phrases built from
 * the page name and its classical (Sanskrit) name.
 */
export function contentKeywords(
  page: { type: string; title: string; seo_keywords: string | null; body: unknown },
  locale: Locale,
  /** Where therapies are given (placeOf); null leaves the place out. */
  place: string | null = null,
): string[] {
  const own = parseKeywords(page.seo_keywords)
  if (own.length) return own
  const name = page.title.replace(/\s*\(.*?\)\s*/g, ' ').trim()
  const alt = (normalizeBody(page.body).alternateName ?? '').split(/[,/]/)[0]?.trim()
  const lower = locale === 'en' ? name.toLowerCase() : name
  const phrases =
    locale === 'hi'
      ? [`${name} का आयुर्वेदिक इलाज`, `${name} आयुर्वेदिक उपचार`, page.type === 'treatment' ? (place ? `${name} ${place}` : `${name} थेरेपी`) : `${name} ऑनलाइन परामर्श`]
      : page.type === 'treatment'
        ? place
          ? [`${lower} therapy`, `${lower} in ${place.toLowerCase()}`, `${lower} benefits`, `ayurvedic therapy in ${place.toLowerCase()}`]
          : [`${lower} therapy`, `${lower} benefits`, 'ayurvedic therapy']
        : [`${lower} ayurvedic treatment`, `ayurvedic treatment for ${lower}`, `${lower} treatment online`, `${lower} doctor online`]
  return parseKeywords(phrases, alt ? [alt] : [], [name])
}

export type LoadedContentPage = NonNullable<Awaited<ReturnType<typeof loadContentPage>>>

/** City-targeted (or, for an online practice, "online") metadata with hreflang for the languages that exist and an /en canonical on fallback. */
export async function contentPageMetadata(type: PageType, slug: string, locale: Locale): Promise<Metadata> {
  const [res, clinic] = await Promise.all([getContentPage(type, slug, locale), getClinic()])
  // Thrown here (before streaming starts) so an unknown slug gets a real 404 status.
  if (!res) notFound()
  const { page, fallback, available } = res
  const city = placeOf(clinic, type === 'treatment' ? 'therapy' : 'consult', fallback ? 'en' : locale)
  return pageMetadata({
    locale,
    path: contentPath(type, slug),
    title: withCity(page.seo_title || page.headline || page.title, city),
    description: withCity(page.seo_description || page.summary || '', city),
    available,
    canonicalLocale: fallback ? 'en' : undefined,
    image: page.hero_image,
    type: 'article',
    modifiedTime: page.updated_at,
    keywords: contentKeywords(page, fallback ? 'en' : locale, type === 'treatment' ? city : null),
  })
}
