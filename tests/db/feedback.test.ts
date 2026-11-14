/**
 * Database guarantees behind the feedback features, against a throwaway SQLite database
 * (tests/support/db.ts). CHECK constraints refuse to publish a before/after case or approve a
 * testimonial without the patient's consent, whatever code path writes the row.
 *
 * Hiding unpublished cases and unapproved testimonials from visitors is no longer a database rule
 * (row-level security is gone): the public queries filter on `published` / `status` in app code,
 * and the e2e feedback suite checks the public pages.
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { isCheckViolation } from '@/lib/db/errors'
import { results_cases, testimonials } from '@/lib/db/schema'
import { iso } from '@/lib/db/time'
import { createTestDb, errorOf } from '../support/db'

const db = createTestDb()
const TAG = `db-test-${Date.now()}`

type CaseInsert = typeof results_cases.$inferInsert
type TestimonialInsert = typeof testimonials.$inferInsert

const consented = {
  consent_on_file: true,
  consent_date: '2026-11-01',
  consent_scope: ['website'],
  consent_doc_path: 'consents/test/form.pdf',
  before_public_url: '/uploads/results/test-before.webp',
  after_public_url: '/uploads/results/test-after.webp',
} satisfies Partial<CaseInsert>

function newCase(extra: Partial<CaseInsert> = {}) {
  return db
    .insert(results_cases)
    .values({ brand: 'kesh', title: { en: TAG }, ...extra })
    .returning({ id: results_cases.id })
    .get().id
}

const updateCase = (id: string, patch: Partial<CaseInsert>) => () => db.update(results_cases).set(patch).where(eq(results_cases.id, id)).run()
const consentRule = (e: unknown) => isCheckViolation(e, 'results_publish_requires_consent')

describe('results_cases: publishing requires written consent', () => {
  it('rejects publishing a case without consent', () => {
    const id = newCase()
    expect(consentRule(errorOf(updateCase(id, { published: true, published_at: iso() })))).toBe(true)
  })

  it.each<[string, Partial<CaseInsert>]>([
    ['consent not on file', { consent_on_file: false }],
    ['no consent date', { consent_date: null }],
    ['no signed form', { consent_doc_path: null }],
    ['scope excludes the website', { consent_scope: ['social'] }],
    ['no scope at all', { consent_scope: [] }],
    ['consent withdrawn', { consent_withdrawn_at: iso() }],
    ['no public before photo', { before_public_url: null }],
    ['no public after photo', { after_public_url: null }],
  ])('rejects publishing when %s', (_label, patch) => {
    const id = newCase()
    expect(consentRule(errorOf(updateCase(id, { ...consented, ...patch, published: true })))).toBe(true)
    // Inserting it already published is refused the same way.
    expect(consentRule(errorOf(() => newCase({ ...consented, ...patch, published: true })))).toBe(true)
  })

  it('allows publishing once every requirement is met; the draft stays unpublished', () => {
    const draft = newCase(consented)
    const live = newCase(consented)
    updateCase(live, { published: true, published_at: iso() })()
    const rows = db.select({ id: results_cases.id, published: results_cases.published }).from(results_cases).all()
    expect(rows.find((r) => r.id === live)?.published).toBe(true)
    expect(rows.find((r) => r.id === draft)?.published).toBe(false)
  })

  it('refuses to withdraw consent while the case stays published', () => {
    const id = newCase({ ...consented, published: true })
    expect(consentRule(errorOf(updateCase(id, { consent_withdrawn_at: iso() })))).toBe(true)
    // Withdrawing and taking it down (removing the public photos) in one write is fine.
    updateCase(id, { consent_withdrawn_at: iso(), published: false, before_public_url: null, after_public_url: null })()
    expect(db.select().from(results_cases).where(eq(results_cases.id, id)).get()).toMatchObject({ published: false, before_public_url: null })
  })
})

describe('testimonials: approval requires publish consent', () => {
  function newTestimonial(extra: Partial<TestimonialInsert> = {}) {
    return db
      .insert(testimonials)
      .values({ patient_name: TAG, display_name: 'Test P.', rating: 5, body: TAG, source: 'feedback_form', ...extra })
      .returning()
      .get()
  }
  const consentRule = (e: unknown) => isCheckViolation(e, 'testimonials_approved_requires_consent')

  it('stores feedback as pending and private by default', () => {
    expect(newTestimonial()).toMatchObject({ status: 'pending', publish_consent: false, featured: false, is_sample: false })
  })

  it('rejects approving a testimonial without consent', () => {
    const t = newTestimonial()
    expect(consentRule(errorOf(() => db.update(testimonials).set({ status: 'approved' }).where(eq(testimonials.id, t.id)).run()))).toBe(true)
  })

  it('rejects inserting an approved testimonial without consent', () => {
    expect(consentRule(errorOf(() => newTestimonial({ status: 'approved' })))).toBe(true)
  })

  it('rejects withdrawing consent from a testimonial that stays approved', () => {
    const t = newTestimonial({ publish_consent: true, status: 'approved' })
    expect(consentRule(errorOf(() => db.update(testimonials).set({ publish_consent: false }).where(eq(testimonials.id, t.id)).run()))).toBe(true)
  })

  it('approves with consent; pending ones stay pending', () => {
    const pending = newTestimonial({ publish_consent: true })
    const approved = newTestimonial({ publish_consent: true })
    db.update(testimonials).set({ status: 'approved', approved_at: iso() }).where(eq(testimonials.id, approved.id)).run()
    const statuses = db.select({ id: testimonials.id, status: testimonials.status }).from(testimonials).all()
    expect(statuses.find((r) => r.id === approved.id)?.status).toBe('approved')
    expect(statuses.find((r) => r.id === pending.id)?.status).toBe('pending')
  })

  it('needs some content and a rating from 1 to 5', () => {
    expect(isCheckViolation(errorOf(() => newTestimonial({ body: null, rating: null, youtube_id: null })), 'testimonials_has_content')).toBe(true)
    expect(isCheckViolation(errorOf(() => newTestimonial({ rating: 6 })), 'testimonials_rating')).toBe(true)
    expect(isCheckViolation(errorOf(() => newTestimonial({ rating: 0 })), 'testimonials_rating')).toBe(true)
    expect(newTestimonial({ body: null, rating: null, youtube_id: 'dQw4w9WgXcQ' }).youtube_id).toBe('dQw4w9WgXcQ')
  })
})
