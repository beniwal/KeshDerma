/**
 * Pure rules for saving a post from the admin editor: publish state, tags, IST date inputs.
 * No server dependencies (unit tested directly).
 */
import { istToUtc } from '@/lib/time'
import { SLUG_PATTERN } from './content'

export type EditorStatus = 'draft' | 'scheduled' | 'published' | 'archived'

/** "2026-11-09T10:30" (IST wall clock from <input type="datetime-local">) to a UTC ISO string. */
export function istLocalToIso(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value.trim())
  if (!m) return null
  const d = istToUtc(m[1], m[2])
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/**
 * Decide the stored status and published_at.
 * - published: publish time defaults to the existing one, else now; a future time is an error (use Scheduled).
 * - scheduled: needs a future time; the cron job publishes it when the time passes.
 * - draft / archived: keep whatever time was entered (or the existing one).
 */
export function resolvePublishState(input: {
  status: EditorStatus
  publishedAtLocal: string
  existingPublishedAt: string | null
  now: Date
}): { ok: true; status: EditorStatus; publishedAt: string | null } | { ok: false; field: 'published_at'; error: string } {
  const entered = input.publishedAtLocal ? istLocalToIso(input.publishedAtLocal) : null
  if (input.publishedAtLocal && !entered) return { ok: false, field: 'published_at', error: 'Enter a valid date and time.' }
  const now = input.now.getTime()
  switch (input.status) {
    case 'published': {
      const at = entered ?? input.existingPublishedAt ?? input.now.toISOString()
      if (new Date(at).getTime() > now + 60_000) {
        return { ok: false, field: 'published_at', error: 'This time is in the future. Choose “Scheduled” to publish it later.' }
      }
      return { ok: true, status: 'published', publishedAt: at }
    }
    case 'scheduled': {
      if (!entered) return { ok: false, field: 'published_at', error: 'Choose when the post should go live.' }
      if (new Date(entered).getTime() <= now) return { ok: false, field: 'published_at', error: 'Choose a time in the future, or publish now.' }
      return { ok: true, status: 'scheduled', publishedAt: entered }
    }
    default:
      return { ok: true, status: input.status, publishedAt: entered ?? input.existingPublishedAt }
  }
}

/** "Hair fall, acne , hair-fall" -> ["hair-fall", "acne"]: lowercase slugs, de-duplicated, at most 20. */
export function parseTags(input: string): string[] {
  const out: string[] = []
  for (const raw of input.split(/[,\n]/)) {
    const tag = raw
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
    if (tag && SLUG_PATTERN.test(tag) && !out.includes(tag)) out.push(tag)
  }
  return out.slice(0, 20)
}

/** Character budgets shown in the editor (Google truncates around these lengths). */
export const SEO_TITLE_MAX = 42 // " | KeshDerma Clinic" (19 characters) is appended
export const SEO_DESCRIPTION_MAX = 155
