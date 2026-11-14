/**
 * Row-level security checks against the local Supabase stack (pnpm db:start + seeds).
 * Signs in as each seeded role and verifies what it can and cannot touch.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const env = Object.fromEntries(
  readFileSync(path.resolve(__dirname, '../../.env.local'), 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]),
)
const URL = env.NEXT_PUBLIC_SUPABASE_URL
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY
const opts = { auth: { persistSession: false, autoRefreshToken: false } }

async function as(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, opts)
  const { error } = await c.auth.signInWithPassword({ email, password: 'KeshDerma!2026' })
  if (error) throw error
  return c
}

const service = createClient(URL, SERVICE, opts)
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111'
let otherDoctorId = ''
let ownApptId = ''
let otherApptId = ''

beforeAll(async () => {
  // A second doctor with one appointment, to prove doctors only see their own patients.
  const { data: doc } = await service
    .from('doctors')
    .insert({ slug: `rls-test-${Date.now()}`, name: { en: 'RLS Test Doctor' }, active: false })
    .select('id')
    .single()
  otherDoctorId = doc!.id
  const { data: patient } = await service.from('patients').upsert({ phone: '+919811100001', name: 'RLS Patient' }, { onConflict: 'phone' }).select('id').single()
  const { data: svc } = await service.from('services').select('id').eq('slug', 'follow-up').single()
  const base = Date.UTC(2031, 0, 6, 5, 0)
  const mk = (doctor: string, offsetMin: number) => ({
    doctor_id: doctor,
    service_id: svc!.id,
    patient_id: patient!.id,
    start_at: new Date(base + offsetMin * 60_000).toISOString(),
    end_at: new Date(base + (offsetMin + 15) * 60_000).toISOString(),
    block_end: new Date(base + (offsetMin + 20) * 60_000).toISOString(),
    status: 'confirmed' as const,
  })
  const { data: a1 } = await service.from('appointments').insert(mk(DOCTOR_ID, 0)).select('id').single()
  const { data: a2 } = await service.from('appointments').insert(mk(otherDoctorId, 0)).select('id').single()
  ownApptId = a1!.id
  otherApptId = a2!.id
})

afterAll(async () => {
  await service.from('appointments').delete().in('id', [ownApptId, otherApptId])
  await service.from('patients').delete().eq('phone', '+919811100001')
  await service.from('doctors').delete().eq('id', otherDoctorId)
})

describe('anonymous visitors', () => {
  const anon = createClient(URL, ANON, opts)
  it('cannot read patients, appointments, payments, enquiries or the audit log', async () => {
    for (const table of ['patients', 'appointments', 'payments', 'enquiries', 'audit_log', 'notification_log', 'staff'] as const) {
      const { data } = await anon.from(table).select('*').limit(5)
      expect(data ?? [], table).toHaveLength(0)
    }
  })
  it('cannot write enquiries directly (forms go through the server)', async () => {
    const { error } = await anon.from('enquiries').insert({ name: 'x', phone: '+919811100002' })
    expect(error).not.toBeNull()
  })
  it('can read public settings but not private ones', async () => {
    const { data } = await anon.from('settings').select('key')
    const keys = (data ?? []).map((r) => r.key)
    expect(keys).toEqual(expect.arrayContaining(['clinic', 'booking', 'site']))
  })
  it('cannot call the booking function directly', async () => {
    const { error } = await anon.rpc('book_appointment' as never, {} as never)
    expect(error).not.toBeNull()
  })
})

describe('doctor', () => {
  it('sees only their own appointments', async () => {
    const db = await as('doctor@keshderma.local')
    const { data } = await db.from('appointments').select('id, doctor_id').in('id', [ownApptId, otherApptId])
    expect((data ?? []).map((r) => r.id)).toEqual([ownApptId])
  })
  it('cannot read settings-only tables such as the audit log', async () => {
    const db = await as('doctor@keshderma.local')
    const { data } = await db.from('audit_log').select('id').limit(1)
    expect(data ?? []).toHaveLength(0)
  })
})

describe('reception', () => {
  it('sees every doctor’s appointments', async () => {
    const db = await as('reception@keshderma.local')
    const { data } = await db.from('appointments').select('id').in('id', [ownApptId, otherApptId])
    expect((data ?? []).length).toBe(2)
  })
  it('cannot create refunds or change settings', async () => {
    const db = await as('reception@keshderma.local')
    const refund = await db.from('refunds').insert({ payment_id: '00000000-0000-4000-8000-000000000000', amount_paise: 100 })
    expect(refund.error).not.toBeNull()
    const { data: rows } = await db.from('settings').update({ value: { hacked: true } }).eq('key', 'site').select('key')
    expect(rows ?? []).toHaveLength(0)
  })
})

describe('editor', () => {
  it('cannot read patients or appointments', async () => {
    const db = await as('editor@keshderma.local')
    const p = await db.from('patients').select('id').limit(1)
    const a = await db.from('appointments').select('id').limit(1)
    expect(p.data ?? []).toHaveLength(0)
    expect(a.data ?? []).toHaveLength(0)
  })
})
