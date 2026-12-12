/**
 * Website text and the doctor profile, edited through the admin actions against a throwaway app
 * database:
 *  - an edit shows in the dictionary the website renders from, in that language only
 *  - putting the original text back removes the stored edit
 *  - a bad placeholder is refused and nothing in the section is written
 *  - only roles with the content permission can edit
 *  - the doctor profile saves the doctor's record, its page text and the clinic's doctor name
 */
import { asc, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { db, doctors, settings, site_text } from '@/lib/db'
import { can, type StaffUser } from '@/lib/auth/staff-core'
import { baseMessages } from '@/i18n/messages'
import { addStaff, setupAppDb } from '../support/app-db'

let current: StaffUser
vi.mock('@/lib/auth/staff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/staff')>()),
  requireRole: vi.fn(async (permission: Parameters<typeof can>[1]) => {
    if (!can(current, permission)) throw new Error('NEXT_HTTP_ERROR_FALLBACK;403')
    return current
  }),
}))
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn(), cacheLife: vi.fn(), cacheTag: vi.fn() }))

const { saveTextSection } = await import('@/app/admin/(protected)/content/text/actions')
const { saveDoctorProfile } = await import('@/app/admin/(protected)/content/doctor/actions')
const { dictionaryFor } = await import('@/i18n/dictionaries')

await setupAppDb()
let editor: StaffUser
let reception: StaffUser

const user = (id: string, role: StaffUser['role']): StaffUser => ({ id, email: `${role}@keshderma.test`, fullName: role, role, doctorId: null, aal: 'aal2' })

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item)
  return fd
}

const heroForm = (en: Record<string, unknown>, hi: Record<string, unknown> = {}) => form({ values: JSON.stringify({ en, hi }) })

beforeAll(async () => {
  editor = user(await addStaff('editor@keshderma.test', 'editor'), 'editor')
  reception = user(await addStaff('reception@keshderma.test', 'reception'), 'reception')
})

describe('website text', () => {
  it('shows an edit in that language only', async () => {
    current = editor
    const res = await saveTextSection('home', 'hero', {}, heroForm({ 'home.hero.lead': 'A new opening line.' }))
    expect(res).toMatchObject({ ok: true })
    expect((await dictionaryFor('en')).home.hero.lead).toBe('A new opening line.')
    expect((await dictionaryFor('hi')).home.hero.lead).toBe(baseMessages.hi.home.hero.lead)
    expect((await dictionaryFor('en')).home.hero.badge).toBe(baseMessages.en.home.hero.badge)
  })

  it('removes the stored edit when the original text is put back', async () => {
    current = editor
    await saveTextSection('home', 'hero', {}, heroForm({ 'home.hero.lead': baseMessages.en.home.hero.lead }))
    expect(await db.select().from(site_text)).toEqual([])
    expect((await dictionaryFor('en')).home.hero.lead).toBe(baseMessages.en.home.hero.lead)
  })

  it('edits lists and saves nothing when one value is wrong', async () => {
    current = editor
    const faqs = [{ q: 'Is it online?', a: 'Yes, by video.' }]
    const bad = await saveTextSection('home', 'faq', {}, form({ values: JSON.stringify({ en: { 'home.faq.items': faqs, 'home.faq.title': 'FAQ for {name}' }, hi: {} }) }))
    expect(bad.ok).toBe(false)
    expect(bad.fieldErrors?.['en:home.faq.title']).toMatch(/placeholder/i)
    expect(await db.select().from(site_text)).toEqual([])

    const good = await saveTextSection('home', 'faq', {}, form({ values: JSON.stringify({ en: { 'home.faq.items': faqs }, hi: {} }) }))
    expect(good.ok).toBe(true)
    expect((await dictionaryFor('en')).home.faq.items).toEqual(faqs)
  })

  it('ignores keys from other sections', async () => {
    current = editor
    await saveTextSection('home', 'hero', {}, heroForm({ 'pages.about.meta.title': 'Hijacked' }))
    expect((await dictionaryFor('en')).pages.about.meta.title).toBe(baseMessages.en.pages.about.meta.title)
  })

  it('is refused to roles without the content permission', async () => {
    current = reception
    await expect(saveTextSection('home', 'hero', {}, heroForm({ 'home.hero.lead': 'x' }))).rejects.toThrow(/403/)
  })
})

describe('doctor profile', () => {
  const doctor = async () => (await db.select().from(doctors).orderBy(asc(doctors.sort)).limit(1))[0]!

  const profile = (overrides: Record<string, string | string[]> = {}) =>
    form({
      name_en: 'Dr. Devendra Singh',
      name_hi: 'डॉ. देवेंद्र सिंह',
      title_en: 'Ayurveda Physician',
      title_hi: '',
      bio_en: 'First paragraph.\r\n\r\nSecond paragraph.',
      bio_hi: '',
      qualifications: JSON.stringify(['B.A.M.S.', 'M.D. (Roga Nidana)', ' ']),
      registration_no: '',
      years_experience: '12',
      languages: ['English', 'Hindi'],
      photo_url: '/images/doctor/dr-devendra-singh.webp',
      text: JSON.stringify({ en: { 'pages.doctor.awards': ['Best paper'], 'pages.doctor.position': 'Associate Professor' }, hi: {} }),
      ...overrides,
    })

  it('saves the record, the page text and the clinic’s doctor name', async () => {
    current = editor
    const res = await saveDoctorProfile((await doctor()).id, {}, profile())
    expect(res).toMatchObject({ ok: true })
    const d = await doctor()
    expect(d.name).toEqual({ en: 'Dr. Devendra Singh', hi: 'डॉ. देवेंद्र सिंह' })
    expect(d.title).toEqual({ en: 'Ayurveda Physician' })
    expect(d.bio?.en).toBe('First paragraph.\n\nSecond paragraph.')
    expect(d.qualifications).toEqual(['B.A.M.S.', 'M.D. (Roga Nidana)'])
    expect(d.years_experience).toBe(12)
    expect(d.registration_no).toBeNull()
    expect((await dictionaryFor('en')).pages.doctor.awards).toEqual(['Best paper'])
    expect((await dictionaryFor('en')).pages.doctor.position).toBe('Associate Professor')
    const clinic = (await db.select().from(settings).where(eq(settings.key, 'clinic')))[0]!.value as { doctorName: unknown }
    expect(clinic.doctorName).toEqual(d.name)
  })

  it('refuses invalid values without changing anything', async () => {
    current = editor
    const before = await doctor()
    const res = await saveDoctorProfile(before.id, {}, profile({ years_experience: 'twelve', name_en: 'Dr. Changed' }))
    expect(res.ok).toBe(false)
    expect(res.fieldErrors?.years_experience).toBeTruthy()
    expect((await doctor()).name).toEqual(before.name)

    const badText = await saveDoctorProfile(before.id, {}, profile({ text: JSON.stringify({ en: { 'pages.doctor.research': [{ value: 'many', label: 'x' }] }, hi: {} }) }))
    expect(badText.ok).toBe(false)
    expect(badText.fieldErrors?.['en:pages.doctor.research']).toMatch(/whole number/)
  })

  it('accepts only known languages and safe photo addresses', async () => {
    current = editor
    expect((await saveDoctorProfile((await doctor()).id, {}, profile({ languages: ['Klingon'] }))).ok).toBe(false)
    for (const photo_url of ['javascript:alert(1)', '//evil.example/x.jpg', 'https://evil.example/x.jpg', '/uploads/../secret']) {
      expect((await saveDoctorProfile((await doctor()).id, {}, profile({ photo_url }))).ok).toBe(false)
    }
    expect((await saveDoctorProfile((await doctor()).id, {}, profile({ photo_url: '/uploads/gallery/2026/12/abc-123.webp' }))).ok).toBe(true)
  })

  it('is refused to roles without the content permission', async () => {
    current = reception
    await expect(saveDoctorProfile((await doctor()).id, {}, profile())).rejects.toThrow(/403/)
  })
})
