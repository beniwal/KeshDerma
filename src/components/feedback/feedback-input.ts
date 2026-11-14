/**
 * Validation for the public post-visit feedback form. Pure (no server imports) so the client form,
 * the server action and the unit tests share one definition.
 */

export const FEEDBACK_LIMITS = { body: 2000, displayName: 60, city: 60 } as const

export type FeedbackField = 'rating' | 'body' | 'displayName' | 'city'
export type FeedbackErrorCode = 'rating' | 'displayName' | 'tooLong'

export type FeedbackInput = {
  rating: 1 | 2 | 3 | 4 | 5
  body: string
  displayName: string
  city: string
  publish: boolean
  ref: string | null
}

/** Appointment references are short uppercase codes (appointments.ref). */
const REF = /^[A-Z0-9]{4,16}$/

export function normalizeRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim().toUpperCase()
  return REF.test(v) ? v : null
}

/** Collapse whitespace and strip control characters from a single-line field. */
export function oneLine(v: string): string {
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Keep line breaks in a comment but drop other control characters and runs of blank lines. */
export function multiLine(v: string): string {
  return v
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function field(fd: FormData, name: string): string {
  const v = fd.get(name)
  return typeof v === 'string' ? v : ''
}

export function parseFeedback(
  fd: FormData,
): { ok: true; data: FeedbackInput } | { ok: false; errors: Partial<Record<FeedbackField, { code: FeedbackErrorCode; max?: number }>> } {
  const ratingRaw = field(fd, 'rating').trim()
  const rating = /^[1-5]$/.test(ratingRaw) ? (Number(ratingRaw) as FeedbackInput['rating']) : null
  const body = multiLine(field(fd, 'body'))
  const displayName = oneLine(field(fd, 'displayName'))
  const city = oneLine(field(fd, 'city'))

  const errors: Partial<Record<FeedbackField, { code: FeedbackErrorCode; max?: number }>> = {}
  if (!rating) errors.rating = { code: 'rating' }
  if (body.length > FEEDBACK_LIMITS.body) errors.body = { code: 'tooLong', max: FEEDBACK_LIMITS.body }
  if (displayName.length < 2) errors.displayName = { code: 'displayName' }
  else if (displayName.length > FEEDBACK_LIMITS.displayName) errors.displayName = { code: 'tooLong', max: FEEDBACK_LIMITS.displayName }
  if (city.length > FEEDBACK_LIMITS.city) errors.city = { code: 'tooLong', max: FEEDBACK_LIMITS.city }
  if (!rating || Object.keys(errors).length) return { ok: false, errors }

  return {
    ok: true,
    data: { rating, body, displayName, city, publish: fd.get('consent') === 'on', ref: normalizeRef(fd.get('ref')) },
  }
}
