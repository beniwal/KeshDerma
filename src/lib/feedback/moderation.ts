import 'server-only'
import { count, desc, eq } from 'drizzle-orm'
import { db, testimonials } from '@/lib/db'
import type { Tx } from '@/lib/db/connection'
import { isCheckViolation } from '@/lib/db/errors'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import type { NewRow } from '@/lib/db/types'
import { audit } from '@/lib/audit'
import type { StaffUser } from '@/lib/auth/staff-core'

/**
 * The feedback queue and one-click moderation, for staff with the "feedback" permission (the
 * caller checks it). Shared by the admin panel and the admin app. Moderation changes the public
 * site, so callers invalidate TAGS.testimonials afterwards.
 */
export const TESTIMONIAL_STATUSES = ['pending', 'approved', 'rejected'] as const
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number]

export async function testimonialCounts(): Promise<Record<TestimonialStatus, number>> {
  const rows = await db.select({ status: testimonials.status, n: count() }).from(testimonials).groupBy(testimonials.status)
  const counts = { pending: 0, approved: 0, rejected: 0 }
  for (const r of rows) if (r.status in counts) counts[r.status as TestimonialStatus] = r.n
  return counts
}

export async function listTestimonials(status: TestimonialStatus, page: number, pageSize: number) {
  return db.query.testimonials.findMany({
    columns: {
      id: true,
      patient_name: true,
      display_name: true,
      city: true,
      rating: true,
      body: true,
      locale: true,
      youtube_id: true,
      condition_slug: true,
      brand: true,
      source: true,
      publish_consent: true,
      status: true,
      featured: true,
      is_sample: true,
      created_at: true,
      approved_at: true,
    },
    with: { appointment: { columns: { id: true, ref: true } } },
    where: eq(testimonials.status, status),
    orderBy: [desc(status === 'approved' ? testimonials.featured : testimonials.created_at), desc(testimonials.created_at), desc(testimonials.id)],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  })
}
export type TestimonialRow = Awaited<ReturnType<typeof listTestimonials>>[number]

/** What the audit log keeps of a testimonial (staff-editable fields and moderation state). */
export const TESTIMONIAL_AUDIT_COLUMNS = {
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

export const MODERATION_OPS = ['approve', 'reject', 'pending', 'feature', 'unfeature', 'delete'] as const
export type ModerationOp = (typeof MODERATION_OPS)[number]

const DONE: Record<ModerationOp, string> = {
  approve: 'Approved and published.',
  reject: 'Rejected.',
  pending: 'Moved back to Pending.',
  feature: 'Featured on the home page.',
  unfeature: 'No longer featured.',
  delete: 'Deleted.',
}

export type ModerationResult = { ok: true; message: string } | { ok: false; code: 'not_found' | 'no_consent' | 'not_approved'; error: string }

/** Approve, reject, back to pending, feature on the home page, or delete. */
export async function moderateTestimonial(user: Pick<StaffUser, 'id' | 'email'>, id: string, op: ModerationOp): Promise<ModerationResult> {
  type Outcome =
    | { done: false; result: ModerationResult }
    | { done: true; before: Awaited<ReturnType<typeof lockTestimonial>> & {}; patch: Partial<NewRow<'testimonials'>> | null }
  // The row is locked while its state is checked and changed, so the checks (consent, approved
  // before featuring) still hold when the update lands.
  let outcome: Outcome
  try {
    outcome = await withTx(db, async (t): Promise<Outcome> => {
      const before = await lockTestimonial(t, id)
      if (!before) return { done: false, result: { ok: false, code: 'not_found', error: 'This testimonial no longer exists.' } }

      if (op === 'delete') {
        await t.delete(testimonials).where(eq(testimonials.id, id))
        return { done: true, before, patch: null }
      }

      let patch: Partial<NewRow<'testimonials'>>
      switch (op) {
        case 'approve':
          if (!before.publish_consent) {
            return { done: false, result: { ok: false, code: 'no_consent', error: 'This patient did not agree to publication, so it cannot be approved.' } }
          }
          patch = { status: 'approved', approved_by: user.id, approved_at: iso() }
          break
        case 'reject':
          patch = { status: 'rejected', featured: false, approved_by: null, approved_at: null }
          break
        case 'pending':
          patch = { status: 'pending', featured: false, approved_by: null, approved_at: null }
          break
        case 'feature':
          if (before.status !== 'approved') return { done: false, result: { ok: false, code: 'not_approved', error: 'Approve the testimonial before featuring it.' } }
          patch = { featured: true }
          break
        case 'unfeature':
          patch = { featured: false }
          break
      }
      await t.update(testimonials).set(patch).where(eq(testimonials.id, id))
      return { done: true, before, patch }
    })
  } catch (e) {
    // The database refuses an approved testimonial without publish consent.
    if (isCheckViolation(e, 'testimonials_approved_requires_consent')) return { ok: false, code: 'no_consent', error: 'Publishing needs the patient’s consent.' }
    throw e
  }
  if (!outcome.done) return outcome.result
  const { before, patch } = outcome
  if (!patch) {
    await audit(user, 'testimonial.delete', 'testimonial', id, { before })
    return { ok: true, message: DONE.delete }
  }
  await audit(user, `testimonial.${op}`, 'testimonial', id, { before: { status: before.status, featured: before.featured }, after: patch })
  return { ok: true, message: DONE[op] }
}

async function lockTestimonial(conn: Tx, id: string) {
  const [row] = await conn.select(TESTIMONIAL_AUDIT_COLUMNS).from(testimonials).where(eq(testimonials.id, id)).for('update')
  return row
}
