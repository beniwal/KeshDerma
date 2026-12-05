import type { Metadata } from 'next'
import { SITE_URL } from '@/config/site'
import { localeLabels, locales, type Locale } from '@/i18n/config'

export type PageMetaInput = {
  locale: Locale
  /** Path without locale prefix, e.g. "/conditions/acne". Use "/" for home. */
  path: string
  title: string
  description: string
  /** Locales that actually have this page (for hreflang). Defaults to all. */
  available?: readonly Locale[]
  image?: string | null
  type?: 'website' | 'article'
  publishedTime?: string
  modifiedTime?: string
  noindex?: boolean
  /** When a Hindi URL shows English content, canonicalise to English. */
  canonicalLocale?: Locale
}

export function localizedUrl(locale: Locale, path: string): string {
  const clean = path === '/' ? '' : path.startsWith('/') ? path : `/${path}`
  return `${SITE_URL}/${locale}${clean}`
}

/** Build Next.js Metadata with canonical, hreflang alternates and Open Graph. */
export function pageMetadata(input: PageMetaInput): Metadata {
  const available = input.available ?? locales
  const canonical = localizedUrl(input.canonicalLocale ?? input.locale, input.path)
  const languages: Record<string, string> = {}
  for (const l of available) languages[localeLabels[l].intl] = localizedUrl(l, input.path)
  if (available.includes('en')) languages['x-default'] = localizedUrl('en', input.path)

  return {
    title: input.title,
    description: input.description,
    alternates: { canonical, languages },
    robots: input.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: input.type ?? 'website',
      url: canonical,
      title: input.title,
      description: input.description,
      siteName: 'KeshDerma Clinic',
      locale: localeLabels[input.locale].og,
      alternateLocale: available.filter((l) => l !== input.locale).map((l) => localeLabels[l].og),
      ...(input.image ? { images: [{ url: input.image }] } : {}),
      ...(input.type === 'article'
        ? { publishedTime: input.publishedTime, modifiedTime: input.modifiedTime }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: input.title,
      description: input.description,
      ...(input.image ? { images: [input.image] } : {}),
    },
  }
}

/**
 * What "{city}" stands for in titles: the clinic's city, or null when consultations are online
 * only. In-person therapies are given at the partner hospital, so pages about them name its city.
 */
export function placeOf(clinic: { onlineOnly: boolean; address: { city: string } }, kind: 'consult' | 'therapy' = 'consult', locale: Locale = 'en'): string | null {
  if (!clinic.onlineOnly) return clinic.address.city
  return kind === 'therapy' ? (locale === 'hi' ? 'नई दिल्ली' : 'New Delhi') : null
}

const DEVANAGARI = /[\u0900-\u097F]/

/**
 * Replace "{city}" in titles and descriptions with the clinic's city. With no city (an online
 * practice) the place is reworded instead: "Acne treatment in {city}" becomes "Acne treatment
 * online", "Clinic, {city}" drops the city, and "{city} में …" becomes "ऑनलाइन …".
 */
export function withCity(text: string, city: string | null): string {
  if (!text.includes('{city}')) return text
  if (city !== null) return text.replaceAll('{city}', city)
  const online = (before: string) => (/^[A-Z]/.test(before) ? 'Online' : 'online')
  return text
    .replace(/(\S+)\s+in\s+\{city\}/g, (_, before: string) => (/^online$/i.test(before) ? before : `${before} ${online(before)}`))
    .replace(/,\s*\{city\}/g, '')
    .replace(/\{city\}\s+स्थित\s+/g, '')
    .replace(/\{city\}\s+में\s+/g, 'ऑनलाइन ')
    .replace(/\{city\}/g, DEVANAGARI.test(text) ? 'ऑनलाइन' : 'online')
}
