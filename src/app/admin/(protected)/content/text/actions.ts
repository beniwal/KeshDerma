'use server'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { locales, type Locale } from '@/i18n/config'
import { findSection } from '@/lib/site-text/catalog'
import { refreshSiteText, saveSiteText, type TextEdit } from '@/lib/site-text/save'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'

/**
 * Saves one section of website text in both languages. The form posts every value in the section
 * as JSON: { en: { key: value }, hi: { key: value } }.
 */
export async function saveTextSection(group: string, name: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const section = findSection(group, name)
  if (!section) return failure('This section no longer exists. Reload the page.')

  let posted: unknown
  try {
    posted = JSON.parse(str(fd, 'values') || '{}')
  } catch {
    return failure('The form could not be read. Reload the page and try again.')
  }
  const keys = new Set(section.units.map((u) => u.key))
  const edits: TextEdit[] = []
  for (const locale of locales as readonly Locale[]) {
    const values = (posted as Record<string, unknown>)?.[locale]
    if (!values || typeof values !== 'object') continue
    for (const [key, value] of Object.entries(values)) if (keys.has(key)) edits.push({ locale, key, value })
  }

  const result = await saveSiteText(edits, user.id)
  if (!result.ok) return failure('Some text needs correcting. See the highlighted fields.', result.errors)
  if (result.changes.length === 0) return success('No changes to save.')
  await audit(user, 'site_text.update', 'site_text', section.id, {
    before: Object.fromEntries(result.changes.map((c) => [`${c.locale}:${c.key}`, c.before])),
    after: Object.fromEntries(result.changes.map((c) => [`${c.locale}:${c.key}`, c.after])),
  })
  refreshSiteText()
  return success(`Saved ${result.changes.length} change${result.changes.length === 1 ? '' : 's'}. The website updates immediately.`)
}
