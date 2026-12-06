import 'server-only'
import { revalidatePath } from 'next/cache'
import { and, eq } from 'drizzle-orm'
import { db, site_text } from '@/lib/db'
import { iso } from '@/lib/db/time'
import type { Json } from '@/lib/db/types'
import type { Locale } from '@/i18n/config'
import { baseMessages } from '@/i18n/messages'
import { checkValue, getAt, sameValue } from './shape'
import { SITE_TEXT_UNITS, siteTextRows } from './store'

export type TextEdit = { locale: Locale; key: string; value: unknown }
export type TextChange = { locale: Locale; key: string; before: unknown; after: unknown }

/** Field errors are keyed "locale:key", e.g. "hi:home.hero.title". */
export type SaveTextResult = { ok: true; changes: TextChange[] } | { ok: false; errors: Record<string, string> }

export function errorKey(locale: Locale, key: string) {
  return `${locale}:${key}`
}

/**
 * Checks and stores edited website text. A value that is empty, or the same as the message file,
 * removes the edit so the shipped text shows again (and later improvements to it come through).
 * Nothing is written unless every value passes. The caller audits the returned changes and calls
 * `refreshSiteText()`.
 */
export function saveSiteText(edits: TextEdit[], userId: string): SaveTextResult {
  const errors: Record<string, string> = {}
  const current = new Map(siteTextRows().map((r) => [errorKey(r.locale, r.key), r.value]))
  const plan: { locale: Locale; key: string; value: Json | null; before: unknown }[] = []

  for (const edit of edits) {
    const unit = SITE_TEXT_UNITS.get(edit.key)
    if (!unit) {
      errors[errorKey(edit.locale, edit.key)] = 'This text no longer exists. Reload the page.'
      continue
    }
    const fallback = getAt(baseMessages[edit.locale], edit.key)
    // Empty text means "use the original"; an empty list is a real choice (hide the list).
    const empty = unit.type === 'text' && typeof edit.value === 'string' && edit.value.trim() === ''
    let value: Json | null = null
    if (!empty) {
      const checked = checkValue(unit, edit.value)
      if (!checked.ok) {
        errors[errorKey(edit.locale, edit.key)] = checked.error
        continue
      }
      value = sameValue(checked.value, fallback) ? null : (checked.value as Json)
    }
    const before = current.get(errorKey(edit.locale, edit.key))
    if (sameValue(before ?? null, value)) continue
    plan.push({ locale: edit.locale, key: edit.key, value, before: before ?? null })
  }

  if (Object.keys(errors).length) return { ok: false, errors }

  const now = iso()
  db.transaction((tx) => {
    for (const p of plan) {
      const where = and(eq(site_text.locale, p.locale), eq(site_text.key, p.key))
      if (p.value === null) tx.delete(site_text).where(where).run()
      else
        tx.insert(site_text)
          .values({ locale: p.locale, key: p.key, value: p.value, updated_by: userId, updated_at: now })
          .onConflictDoUpdate({ target: [site_text.locale, site_text.key], set: { value: p.value, updated_by: userId, updated_at: now } })
          .run()
    }
  })
  return { ok: true, changes: plan.map((p) => ({ locale: p.locale, key: p.key, before: p.before, after: p.value })) }
}

/**
 * Website text appears on nearly every page and inside cached parts of pages, so an edit
 * refreshes the whole public site rather than chasing individual cache tags.
 */
export function refreshSiteText() {
  revalidatePath('/', 'layout')
}
