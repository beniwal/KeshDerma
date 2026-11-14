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

/** Replace "{city}" in admin-entered titles with the clinic's city. */
export function withCity(text: string, city: string): string {
  return text.replaceAll('{city}', city)
}
