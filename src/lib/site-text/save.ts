import 'server-only'
import { revalidatePath, updateTag } from 'next/cache'
import { TAGS } from '@/lib/cache-tags'
import { and, eq, inArray } from 'drizzle-orm'
import { db, site_text } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import type { Json } from '@/lib/db/types'
import type { Locale } from '@/i18n/config'
import { baseMessages } from '@/i18n/messages'
import { checkValue, getAt, sameValue } from './shape'
import { SITE_TEXT_UNITS } from './store'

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
export async function saveSiteText(edits: TextEdit[], userId: string): Promise<SaveTextResult> {
  const errors: Record<string, string> = {}
  const valid: { locale: Locale; key: string; value: Json | null }[] = []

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
    valid.push({ locale: edit.locale, key: edit.key, value })
  }

  if (Object.keys(errors).length) return { ok: false, errors }
  if (valid.length === 0) return { ok: true, changes: [] }

  const now = iso()
  const plan = await withTx(db, async (tx) => {
    // The current edits, locked so a concurrent save can't change them between this read and the
    // writes below (the returned "before" values are what this save replaced).
    const rows = await tx
      .select({ locale: site_text.locale, key: site_text.key, value: site_text.value })
      .from(site_text)
      .where(
        and(
          inArray(site_text.locale, [...new Set(valid.map((v) => v.locale))]),
          inArray(site_text.key, [...new Set(valid.map((v) => v.key))]),
        ),
      )
      .for('update')
    const current = new Map(rows.map((r) => [errorKey(r.locale, r.key), r.value as unknown]))
    const plan: { locale: Locale; key: string; value: Json | null; before: unknown }[] = []
    for (const v of valid) {
      const before = current.get(errorKey(v.locale, v.key))
      if (sameValue(before ?? null, v.value)) continue
      plan.push({ ...v, before: before ?? null })
    }
    for (const p of plan) {
      const where = and(eq(site_text.locale, p.locale), eq(site_text.key, p.key))
      if (p.value === null) await tx.delete(site_text).where(where)
      else
        await tx
          .insert(site_text)
          .values({ locale: p.locale, key: p.key, value: p.value, updated_by: userId, updated_at: now })
          .onDuplicateKeyUpdate({ set: { value: p.value, updated_by: userId, updated_at: now } })
    }
    return plan
  })
  return { ok: true, changes: plan.map((p) => ({ locale: p.locale, key: p.key, before: p.before, after: p.value })) }
}

/**
 * Website text appears on nearly every page and inside cached parts of pages, so an edit expires
 * the cached dictionary and refreshes the whole public site rather than chasing individual tags.
 * Server Actions only (updateTag).
 */
export function refreshSiteText() {
  updateTag(TAGS.siteText)
  revalidatePath('/', 'layout')
}
