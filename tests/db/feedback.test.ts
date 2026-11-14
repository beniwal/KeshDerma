/**
 * Database guarantees behind the feedback features (local Supabase stack). Even the service role
 * cannot publish a before/after case or a testimonial without the patient's consent.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Database } from '@/lib/supabase/database.types'

const env = Object.fromEntries(
  readFileSync(path.resolve(__dirname, '../../.env.local'), 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]),
)
const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const service = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts)
const anon = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, opts)

const TAG = `db-test-${Date.now()}`
const caseIds: string[] = []
const testimonialIds: string[] = []

afterAll(async () => {
  if (caseIds.length) await service.from('results_cases').delete().in('id', caseIds)
  if (testimonialIds.length) await service.from('testimonials').delete().in('id', testimonialIds)
})

const CHECK_VIOLATION = '23514'

const consented = {
  consent_on_file: true,
  consent_date: '2026-11-01',
  consent_scope: ['website'],
  consent_doc_path: 'consents/test/form.pdf',
  before_public_url: 'http://127.0.0.1:54321/storage/v1/object/public/public-media/results/test-before.webp',
  after_public_url: 'http://127.0.0.1:54321/storage/v1/object/public/public-media/results/test-after.webp',
}

async function newCase(extra: Database['public']['Tables']['results_cases']['Insert'] | object = {}) {
  const { data, error } = await service
    .from('results_cases')
    .insert({ brand: 'kesh', title: { en: TAG }, ...extra })
    .select('id')
    .single()
  if (error) throw error
  caseIds.push(data.id)
  return data.id
}

describe('results_cases: publishing requires written consent', () => {
  it('rejects publishing a case without consent', async () => {
    const id = await newCase()
    const { error } = await service.from('results_cases').update({ published: true, published_at: new Date().toISOString() }).eq('id', id)
    expect(error?.code).toBe(CHECK_VIOLATION)
    expect(error?.message).toContain('results_publish_requires_consent')
  })

  it.each([
    ['consent not on file', { consent_on_file: false }],
    ['no consent date', { consent_date: null }],
    ['no signed form', { consent_doc_path: null }],
    ['scope excludes the website', { consent_scope: ['social'] }],
    ['consent withdrawn', { consent_withdrawn_at: new Date().toISOString() }],
    ['no public before photo', { before_public_url: null }],
    ['no public after photo', { after_public_url: null }],
  ])('rejects publishing when %s', async (_label, patch) => {
    const id = await newCase()
    const { error } = await service
      .from('results_cases')
      .update({ ...consented, ...patch, published: true })
      .eq('id', id)
    expect(error?.code).toBe(CHECK_VIOLATION)
  })

  it('allows publishing once every requirement is met, and hides unpublished cases from the public', async () => {
    const draft = await newCase(consented)
    const live = await newCase(consented)
    const { error } = await service.from('results_cases').update({ published: true, published_at: new Date().toISOString() }).eq('id', live)
    expect(error).toBeNull()

    const { data } = await anon.from('results_cases').select('id').in('id', [draft, live])
    expect(data?.map((r) => r.id)).toEqual([live])
  })

  it('refuses to withdraw consent while the case stays published', async () => {
    const id = await newCase({ ...consented, published: true })
    const { error } = await service.from('results_cases').update({ consent_withdrawn_at: new Date().toISOString() }).eq('id', id)
    expect(error?.code).toBe(CHECK_VIOLATION)
    const ok = await service
      .from('results_cases')
      .update({ consent_withdrawn_at: new Date().toISOString(), published: false, before_public_url: null, after_public_url: null })
      .eq('id', id)
    expect(ok.error).toBeNull()
  })
})

describe('testimonials: approval requires publish consent', () => {
  async function newTestimonial(extra: object = {}) {
    const { data, error } = await service
      .from('testimonials')
      .insert({ patient_name: TAG, display_name: 'Test P.', rating: 5, body: TAG, source: 'feedback_form', ...extra })
      .select('id, status, publish_consent')
      .single()
    if (error) throw error
    testimonialIds.push(data.id)
    return data
  }

  it('stores feedback as pending and private by default', async () => {
    const t = await newTestimonial()
    expect(t).toMatchObject({ status: 'pending', publish_consent: false })
  })

  it('rejects approving a testimonial without consent', async () => {
    const t = await newTestimonial()
    const { error } = await service.from('testimonials').update({ status: 'approved' }).eq('id', t.id)
    expect(error?.code).toBe(CHECK_VIOLATION)
  })

  it('rejects inserting an approved testimonial without consent', async () => {
    const { error } = await service.from('testimonials').insert({ patient_name: TAG, display_name: 'X', body: TAG, status: 'approved' })
    expect(error?.code).toBe(CHECK_VIOLATION)
  })

  it('approves with consent; the public sees approved rows only', async () => {
    const pending = await newTestimonial({ publish_consent: true })
    const approved = await newTestimonial({ publish_consent: true })
    const { error } = await service.from('testimonials').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('id', approved.id)
    expect(error).toBeNull()

    const { data } = await anon.from('testimonials').select('id').in('id', [pending.id, approved.id])
    expect(data?.map((r) => r.id)).toEqual([approved.id])
  })

  it('rejects malformed YouTube ids', async () => {
    const { error } = await service.from('testimonials').insert({ patient_name: TAG, display_name: 'X', youtube_id: 'https://youtu.be/x' })
    expect(error?.code).toBe(CHECK_VIOLATION)
  })

  it('does not let anonymous visitors write testimonials directly', async () => {
    const { error } = await anon.from('testimonials').insert({ patient_name: TAG, display_name: 'X', body: TAG })
    expect(error).not.toBeNull()
  })
})
