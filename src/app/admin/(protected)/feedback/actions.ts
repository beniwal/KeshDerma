'use server'
import { revalidatePath, updateTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { db, testimonials } from '@/lib/db'
import { isCheckViolation } from '@/lib/db/errors'
import { iso } from '@/lib/db/time'
import type { NewRow } from '@/lib/db/types'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { bool, failure, str, success, zodFailure, type ActionState } from '@/lib/admin/action-state'
import { parseYouTubeId } from '@/lib/reviews/youtube'
import { refreshReviews } from '@/lib/reviews/google'

type TestimonialUpdate = Partial<NewRow<'testimonials'>>

const COLUMNS = {
  id: testimonials.id,
  patient_name: testimonials.patient_name,
  display_name: testimonials.display_name,
  city: testimonials.city,
  rating: testimonials.rating,
  body: testimonials.body,
  locale: testimonials.locale,
  youtube_id: testimonials.youtube_id,
  condition_slug: testimonials.condition_slug,
  brand: testimonials.brand,
  source: testimonials.source,
  publish_consent: testimonials.publish_consent,
  status: testimonials.status,
  featured: testimonials.featured,
}

function invalidate() {
  updateTag(TAGS.testimonials)
  revalidatePath('/admin/feedback')
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((v) => v || null)

const fields = {
  display_name: z.string().trim().min(2, 'Enter the name to show.').max(60, 'Keep this under 60 characters.'),
  city: optionalText(60),
  rating: z
    .string()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int().min(1).max(5).nullable()),
  body: optionalText(2000),
  locale: z.enum(['en', 'hi']),
  brand: z.enum(['kesh', 'derma', 'both']),
  condition_slug: z
    .string()
    .trim()
    .regex(/^([a-z0-9-]{1,80})?$/, 'Choose a condition from the list.')
    .transform((v) => v || null),
  youtube: z.string().trim().max(300),
}

function readFields(fd: FormData) {
  return {
    display_name: str(fd, 'display_name'),
    city: str(fd, 'city'),
    rating: str(fd, 'rating'),
    body: str(fd, 'body'),
    locale: str(fd, 'locale'),
    brand: str(fd, 'brand'),
    condition_slug: str(fd, 'condition_slug'),
    youtube: str(fd, 'youtube'),
  }
}

/** Shared checks for create/edit. Returns field errors or the normalised YouTube id. */
function contentErrors(data: { rating: number | null; body: string | null; youtube: string }) {
  const errors: Record<string, string> = {}
  const youtubeId = data.youtube ? parseYouTubeId(data.youtube) : null
  if (data.youtube && !youtubeId) errors.youtube = 'Paste a YouTube link (watch, youtu.be or Shorts) or the 11-character video id.'
  if (!data.body && !youtubeId && data.rating == null) errors.body = 'Add the testimonial text, a rating or a video.'
  return { errors, youtubeId }
}

// ----------------------------------------------------------------------------- create

const createSchema = z.object({ ...fields, patient_name: z.string().trim().min(2, 'Enter the patient’s name (staff only).').max(120) })

/** Add a testimonial received outside the website (WhatsApp, paper form, video). */
export async function createTestimonial(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('feedback')
  const parsed = createSchema.safeParse({ ...readFields(fd), patient_name: str(fd, 'patient_name') })
  if (!parsed.success) return zodFailure(parsed.error)
  const d = parsed.data
  const { errors, youtubeId } = contentErrors(d)
  if (!bool(fd, 'consent')) errors.consent = 'Confirm that the patient agreed to publication.'
  if (Object.keys(errors).length) return failure('Please correct the highlighted fields.', errors)

  const approve = bool(fd, 'approve')
  const row = {
    patient_name: d.patient_name,
    display_name: d.display_name,
    city: d.city,
    rating: d.rating,
    body: d.body,
    locale: d.locale,
    youtube_id: youtubeId,
    condition_slug: d.condition_slug,
    brand: d.brand,
    source: 'admin' as const,
    publish_consent: true,
    status: approve ? ('approved' as const) : ('pending' as const),
    approved_by: approve ? user.id : null,
    approved_at: approve ? iso() : null,
  }
  const data = db.insert(testimonials).values(row).returning({ id: testimonials.id }).get()
  await audit(user, 'testimonial.create', 'testimonial', data.id, { after: { ...row, consent_attested_by: user.email } })
  invalidate()
  return success(approve ? 'Testimonial added and published.' : 'Testimonial added to Pending.')
}

// ----------------------------------------------------------------------------- edit

const editSchema = z.object({ id: z.uuid(), ...fields })

/** Fix typos, the display name or the classification. Publish consent changes are recorded separately. */
export async function updateTestimonial(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('feedback')
  const parsed = editSchema.safeParse({ id: str(fd, 'id'), ...readFields(fd) })
  if (!parsed.success) return zodFailure(parsed.error)
  const d = parsed.data
  const { errors, youtubeId } = contentErrors(d)
  if (Object.keys(errors).length) return failure('Please correct the highlighted fields.', errors)

  const before = db.select(COLUMNS).from(testimonials).where(eq(testimonials.id, d.id)).get()
  if (!before) return failure('This testimonial no longer exists.')

  const consent = bool(fd, 'consent')
  const after: TestimonialUpdate = {
    display_name: d.display_name,
    city: d.city,
    rating: d.rating,
    body: d.body,
    locale: d.locale,
    youtube_id: youtubeId,
    condition_slug: d.condition_slug,
    brand: d.brand,
    publish_consent: consent,
  }
  // Without consent a testimonial cannot stay published (the database enforces this too).
  if (!consent && before.status === 'approved') Object.assign(after, { status: 'pending', featured: false, approved_at: null, approved_by: null })

  db.update(testimonials).set(after).where(eq(testimonials.id, d.id)).run()

  const prev = before as Record<string, unknown>
  const changed = Object.fromEntries(Object.entries(after).filter(([k, v]) => prev[k] !== v))
  const beforeChanged = Object.fromEntries(Object.keys(changed).map((k) => [k, prev[k]]))
  if (Object.keys(changed).length) {
    await audit(user, 'testimonial.edit', 'testimonial', d.id, { before: beforeChanged, after: changed })
    if ('publish_consent' in changed) {
      await audit(user, consent ? 'testimonial.consent_recorded' : 'testimonial.consent_removed', 'testimonial', d.id, {
        before: { publish_consent: before.publish_consent, status: before.status },
        after: { publish_consent: consent, status: after.status ?? before.status },
      })
    }
  }
  invalidate()
  return success(!consent && before.status === 'approved' ? 'Saved. Moved back to Pending because publish consent was removed.' : 'Saved.')
}

// ----------------------------------------------------------------------------- moderation

const moderateSchema = z.object({
  id: z.uuid(),
  op: z.enum(['approve', 'reject', 'pending', 'feature', 'unfeature', 'delete']),
})

/** One-click moderation from the queue: approve, reject, back to pending, feature on home, delete. */
export async function moderateTestimonial(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('feedback')
  const parsed = moderateSchema.safeParse({ id: str(fd, 'id'), op: str(fd, 'op') })
  if (!parsed.success) return failure('Unknown action.')
  const { id, op } = parsed.data
  const before = db.select(COLUMNS).from(testimonials).where(eq(testimonials.id, id)).get()
  if (!before) return failure('This testimonial no longer exists.')

  if (op === 'delete') {
    db.delete(testimonials).where(eq(testimonials.id, id)).run()
    await audit(user, 'testimonial.delete', 'testimonial', id, { before })
    invalidate()
    return success('Deleted.')
  }

  let patch: TestimonialUpdate
  switch (op) {
    case 'approve':
      if (!before.publish_consent) return failure('This patient did not agree to publication, so it cannot be approved.')
      patch = { status: 'approved', approved_by: user.id, approved_at: iso() }
      break
    case 'reject':
      patch = { status: 'rejected', featured: false, approved_by: null, approved_at: null }
      break
    case 'pending':
      patch = { status: 'pending', featured: false, approved_by: null, approved_at: null }
      break
    case 'feature':
      if (before.status !== 'approved') return failure('Approve the testimonial before featuring it.')
      patch = { featured: true }
      break
    case 'unfeature':
      patch = { featured: false }
      break
  }
  try {
    db.update(testimonials).set(patch).where(eq(testimonials.id, id)).run()
  } catch (e) {
    // The database refuses an approved testimonial without publish consent.
    if (isCheckViolation(e, 'testimonials_approved_requires_consent')) return failure('Publishing needs the patient’s consent.')
    throw e
  }
  await audit(user, `testimonial.${op}`, 'testimonial', id, {
    before: { status: before.status, featured: before.featured },
    after: patch,
  })
  invalidate()
  const done = { approve: 'Approved and published.', reject: 'Rejected.', pending: 'Moved back to Pending.', feature: 'Featured on the home page.', unfeature: 'No longer featured.' }
  return success(done[op])
}

// ----------------------------------------------------------------------------- Google

/** "Refresh now" on the Google tab: fetch from the Places API and store a snapshot. */
export async function refreshGoogleReviews(): Promise<ActionState> {
  const user = await requireRole('feedback')
  const result = await refreshReviews()
  await audit(user, 'reviews.refresh', 'google_review_snapshot', result.snapshotId == null ? null : String(result.snapshotId), {
    after: result.ok ? { rating: result.rating, total: result.total, reviews: result.reviews } : { error: result.error },
  })
  updateTag(TAGS.reviews)
  revalidatePath('/admin/feedback')
  if (!result.ok) return failure(result.error)
  return success(`Updated: ${result.rating ?? '–'} from ${result.total ?? 0} reviews (${result.reviews} shown).`)
}
