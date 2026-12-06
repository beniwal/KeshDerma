import 'server-only'
import { count, max } from 'drizzle-orm'
import { db, site_text } from '@/lib/db'
import type { Locale } from '@/i18n/config'
import { baseMessages, type Dictionary } from '@/i18n/messages'
import { applyOverrides, unitsOf, type Unit } from './shape'

/** Every editable string and list, keyed by its dotted path (from the English messages). */
export const SITE_TEXT_UNITS: ReadonlyMap<string, Unit> = new Map(unitsOf(baseMessages.en).map((u) => [u.key, u]))

export type SiteTextRow = { locale: Locale; key: string; value: unknown }

type Memo = { version: string; rows: SiteTextRow[]; dicts: Partial<Record<Locale, Dictionary>> }

// Survives hot reloads in development; in production there is one server process.
const g = globalThis as unknown as { keshdermaSiteText?: Memo }

/**
 * A cheap fingerprint of the edits (row count and latest change), checked on every read so a save
 * shows up on the next render without restarting. Null when the table is missing (a database not
 * yet migrated, or unit tests): the site then shows the message files as they are.
 */
function version(): string | null {
  try {
    const row = db.select({ n: count(), last: max(site_text.updated_at) }).from(site_text).get()
    return `${row?.n ?? 0}:${row?.last ?? ''}`
  } catch {
    return null
  }
}

function memo(): Memo | null {
  const v = version()
  if (v === null) return null
  if (g.keshdermaSiteText?.version !== v) {
    const rows = db.select({ locale: site_text.locale, key: site_text.key, value: site_text.value }).from(site_text).all()
    g.keshdermaSiteText = { version: v, rows, dicts: {} }
  }
  return g.keshdermaSiteText
}

/** All edits, for the admin editor. */
export function siteTextRows(): SiteTextRow[] {
  return memo()?.rows ?? []
}

/** The website text for a locale: the message files with admin edits laid over them. */
export function siteTextDictionary(locale: Locale): Dictionary {
  const m = memo()
  if (!m || m.rows.length === 0) return baseMessages[locale]
  return (m.dicts[locale] ??= applyOverrides(
    baseMessages[locale],
    SITE_TEXT_UNITS as Map<string, Unit>,
    m.rows.filter((r) => r.locale === locale).map((r) => [r.key, r.value] as [string, unknown]),
  ))
}
