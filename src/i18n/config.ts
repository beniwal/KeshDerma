export const locales = ['en', 'hi'] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = 'en'
export const LOCALE_COOKIE = 'kd_locale'

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value)
}

export const localeLabels: Record<Locale, { short: string; name: string; intl: string; og: string }> = {
  en: { short: 'EN', name: 'English', intl: 'en-IN', og: 'en_IN' },
  hi: { short: 'हिं', name: 'हिन्दी', intl: 'hi-IN', og: 'hi_IN' },
}

/** Swap or add the locale prefix of a pathname: ("/en/blog", "hi") -> "/hi/blog". */
export function withLocale(pathname: string, locale: Locale): string {
  const parts = pathname.split('/')
  if (isLocale(parts[1])) parts[1] = locale
  else parts.splice(1, 0, locale)
  const out = parts.join('/')
  return out.endsWith('/') && out.length > 1 ? out.slice(0, -1) : out
}

/** Build a localized href: href("hi", "/conditions/acne") -> "/hi/conditions/acne". */
export function href(locale: Locale, path: string = '/'): string {
  if (path === '/' || path === '') return `/${locale}`
  return `/${locale}${path.startsWith('/') ? path : `/${path}`}`
}
