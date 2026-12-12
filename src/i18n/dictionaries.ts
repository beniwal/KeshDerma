import 'server-only'
import { cache } from 'react'
import { locale as localeParam } from 'next/root-params'
import { notFound } from 'next/navigation'
import { isLocale, type Locale } from './config'
import { type Dictionary } from './messages'
import { siteTextDictionary } from '@/lib/site-text/store'

export type { Dictionary }

/** Current locale from the `[locale]` root segment. Server Components only. */
export async function getLocale(): Promise<Locale> {
  const value = await localeParam()
  if (!isLocale(value)) notFound()
  return value
}

/** Dictionary for the current request's locale, with text edited in admin. Server Components only. */
export async function getDictionary(): Promise<Dictionary> {
  return dictionaryFor(await getLocale())
}

/**
 * Dictionary for an explicit locale, with text edited in admin. Use in Server Actions, Route
 * Handlers and cached functions. Within one request the edits are read from the database once.
 */
export const dictionaryFor: (locale: Locale) => Promise<Dictionary> = cache((locale: Locale) => siteTextDictionary(locale))
