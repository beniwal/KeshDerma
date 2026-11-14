import type { Locale } from '@/i18n/config'
import type { Json } from '@/lib/supabase/database.types'

/** Bilingual text stored as jsonb: {"en": "...", "hi": "..."}. */
export type I18nText = { en: string; hi?: string }

export function isI18nText(v: unknown): v is I18nText {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as I18nText).en === 'string'
}

/** Resolve bilingual jsonb to a string for the locale, falling back to English. */
export function tx(value: Json | I18nText | null | undefined, locale: Locale): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (isI18nText(value)) {
    const v = locale === 'hi' ? value.hi : value.en
    return v && v.trim() !== '' ? v : value.en
  }
  return ''
}

/** True when a Hindi value exists (used to flag untranslated admin fields). */
export function hasHindi(value: Json | I18nText | null | undefined): boolean {
  return isI18nText(value) && Boolean(value.hi && value.hi.trim())
}
