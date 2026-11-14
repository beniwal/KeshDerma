/**
 * Publishing rules for before/after cases. Pure, so the editor, the server actions and the unit
 * tests share them. They mirror the database check `results_publish_requires_consent`:
 *
 *   published requires consent_on_file, consent_date, consent_doc_path, no withdrawal,
 *   'website' in consent_scope, and both public image URLs (created from the private photos on publish).
 */

export const CONSENT_SCOPES = ['website', 'social'] as const
export type ConsentScope = (typeof CONSENT_SCOPES)[number]

export type CaseConsentFields = {
  consent_on_file: boolean
  consent_date: string | null
  consent_scope: readonly string[]
  consent_doc_path: string | null
  consent_withdrawn_at: string | null
  before_private_path: string | null
  after_private_path: string | null
}

export type PublishGap = 'withdrawn' | 'consent_on_file' | 'consent_date' | 'consent_doc' | 'scope_website' | 'before_photo' | 'after_photo'

export const GAP_LABELS: Record<PublishGap, string> = {
  withdrawn: 'Consent was withdrawn. This case can no longer be published.',
  consent_on_file: 'Confirm that the signed consent form is on file.',
  consent_date: 'Enter the date the consent form was signed.',
  consent_doc: 'Upload the signed consent form.',
  scope_website: 'The consent must cover use on the website.',
  before_photo: 'Upload the before photo.',
  after_photo: 'Upload the after photo.',
}

/** Everything still missing before this case may be published (empty means it can be published). */
export function publishGaps(c: CaseConsentFields): PublishGap[] {
  if (c.consent_withdrawn_at) return ['withdrawn']
  const gaps: PublishGap[] = []
  if (!c.consent_on_file) gaps.push('consent_on_file')
  if (!c.consent_date) gaps.push('consent_date')
  if (!c.consent_doc_path) gaps.push('consent_doc')
  if (!c.consent_scope.includes('website')) gaps.push('scope_website')
  if (!c.before_private_path) gaps.push('before_photo')
  if (!c.after_private_path) gaps.push('after_photo')
  return gaps
}

export function canPublish(c: CaseConsentFields): boolean {
  return publishGaps(c).length === 0
}

/** Keep only known scopes, de-duplicated, in a stable order. */
export function normalizeScopes(values: Iterable<string>): ConsentScope[] {
  const set = new Set(values)
  return CONSENT_SCOPES.filter((s) => set.has(s))
}

/** A consent date must be a real calendar date, not in the future (clinic time is close enough to UTC here). */
export function isValidConsentDate(value: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return false
  return value <= today && value >= '2000-01-01'
}
