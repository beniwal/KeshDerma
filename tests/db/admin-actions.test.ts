/**
 * Admin server actions are public POST endpoints: each must check, on its own, what the signed-in
 * staff member may do. These tests call actions directly as a given role (requireRole is replaced
 * by one that applies the real permission matrix) and try the abuses a lower role could attempt:
 *  - a doctor using "cancel bookings that clash with my leave" to force full refunds on any booking
 *  - an editor marking a blog post as medically reviewed by a doctor
 */
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { appointments, blog_posts, db, doctors, time_off } from '@/lib/db'
import { can, type StaffUser } from '@/lib/auth/staff-core'
import { bookAppointment } from '@/lib/db/procedures'
import { iso } from '@/lib/db/time'
import { addStaff, setupAppDb } from '../support/app-db'

let current: StaffUser
vi.mock('@/lib/auth/staff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/staff')>()),
  requireRole: vi.fn(async (permission: Parameters<typeof can>[1]) => {
    if (!can(current, permission)) throw new Error('NEXT_HTTP_ERROR_FALLBACK;403')
    return current
  }),
}))
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), revalidatePath: vi.fn() }))

const { cancelConflicts } = await import('@/app/admin/(protected)/schedule/actions')
const { savePost } = await import('@/app/admin/(protected)/content/blog/actions')

await setupAppDb()
const DOCTOR = '11111111-1111-4111-8111-111111111111'
const HAIR = '22222222-0000-4000-8000-000000000001'
let OTHER_DOCTOR: string
let owner: StaffUser
let doctor: StaffUser
let editor: StaffUser

const user = (id: string, role: StaffUser['role'], doctorId: string | null = null): StaffUser => ({
  id,
  email: `${role}-${id.slice(0, 4)}@keshderma.test`,
  fullName: role,
  role,
  doctorId,
  aal: 'aal2',
})

beforeAll(async () => {
  OTHER_DOCTOR = randomUUID()
  await db.insert(doctors).values({ id: OTHER_DOCTOR, slug: 'dr-other', name: { en: 'Dr Other' } })
  owner = user(await addStaff('owner@keshderma.test', 'owner'), 'owner')
  doctor = user(await addStaff('doctor@keshderma.test', 'doctor', { doctorId: DOCTOR }), 'doctor', DOCTOR)
  editor = user(await addStaff('editor@keshderma.test', 'editor'), 'editor')
})

let phoneSeq = 0
/** A confirmed, pay-at-clinic booking for the doctor at a fixed future time (IST morning). */
function booking(start: Date, doctorId = DOCTOR) {
  return bookAppointment({
    doctorId,
    serviceId: HAIR,
    startAt: start,
    mode: 'in_clinic',
    patientName: 'Leave Test',
    phone: `+9198700${String(++phoneSeq).padStart(5, '0')}`,
    paymentMode: 'at_clinic',
    source: 'online',
    holdMinutes: 10,
    tokenHash: null,
    locale: 'en',
  })
}

const day = (d: number, hourUtc = 5) => new Date(Date.UTC(2031, 2, d, hourUtc, 0))
async function leave(doctorId: string | null, from: Date, to: Date) {
  const id = randomUUID()
  await db.insert(time_off).values({ id, doctor_id: doctorId, starts_at: iso(from), ends_at: iso(to), reason: 'Leave' })
  return id
}
const statusOf = async (id: string) => (await db.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, id)))[0]?.status

function form(ids: string[]) {
  const fd = new FormData()
  for (const id of ids) fd.append('appointment', id)
  return fd
}

describe('cancelling bookings that clash with leave', () => {
  it('cancels the doctor\'s bookings inside their leave', async () => {
    current = doctor
    const inside = await booking(day(3))
    const off = await leave(DOCTOR, day(3, 0), day(4, 0))
    const res = await cancelConflicts(off, { status: 'idle' } as never, form([inside.id]))
    expect(res).toMatchObject({ ok: true })
    expect(await statusOf(inside.id)).toBe('cancelled')
  })

  it('leaves bookings outside the leave alone, so a full refund cannot be forced on them', async () => {
    current = doctor
    const outside = await booking(day(10))
    const off = await leave(DOCTOR, day(5, 0), day(6, 0))
    await cancelConflicts(off, { status: 'idle' } as never, form([outside.id]))
    expect(await statusOf(outside.id)).toBe('confirmed')
  })

  it('does not let one doctor\'s leave cancel another doctor\'s bookings', async () => {
    current = owner
    const theirs = await booking(day(12), OTHER_DOCTOR)
    const off = await leave(DOCTOR, day(12, 0), day(13, 0))
    await cancelConflicts(off, { status: 'idle' } as never, form([theirs.id]))
    expect(await statusOf(theirs.id)).toBe('confirmed')
  })

  it('refuses a doctor acting on another doctor\'s leave', async () => {
    current = doctor
    const mine = await booking(day(14))
    const off = await leave(OTHER_DOCTOR, day(14, 0), day(15, 0))
    await expect(cancelConflicts(off, { status: 'idle' } as never, form([mine.id]))).rejects.toThrow()
    expect(await statusOf(mine.id)).toBe('confirmed')
  })

  it('applies a clinic-wide closure to every doctor', async () => {
    current = owner
    const a = await booking(day(16))
    const b = await booking(day(16), OTHER_DOCTOR)
    const off = await leave(null, day(16, 0), day(17, 0))
    await cancelConflicts(off, { status: 'idle' } as never, form([a.id, b.id]))
    expect([await statusOf(a.id), await statusOf(b.id)]).toEqual(['cancelled', 'cancelled'])
  })

  it('refuses roles without schedule rights', async () => {
    current = editor
    const off = await leave(DOCTOR, day(18, 0), day(19, 0))
    const booked = await booking(day(18))
    await expect(cancelConflicts(off, { status: 'idle' } as never, form([booked.id]))).rejects.toThrow()
  })
})

describe('medical review sign-off on blog posts', () => {
  const content = JSON.stringify({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oiling the scalp twice a week helps many people with dry, itchy skin.' }] }],
  })

  function postForm(fields: Record<string, string>) {
    const fd = new FormData()
    const base = { locale: 'en', title: 'Scalp oiling', excerpt: '', cover_image: '', cover_alt: '', content, tags: '', author_id: '', faqs: '[]', seo_title: '', seo_description: '', status: 'draft', published_at: '', reviewed_by: '', reviewed_at: '' }
    for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v)
    return fd
  }

  /** Creates a post (the action redirects to the new post's page) and returns its row. */
  async function create(slug: string, fields: Record<string, string> = {}) {
    await savePost({ status: 'idle' } as never, postForm({ slug, ...fields })).catch((e) => {
      if (!String(e?.digest ?? e).includes('NEXT_REDIRECT')) throw e
    })
    return (await db.select().from(blog_posts).where(eq(blog_posts.slug, slug)))[0]!
  }

  it('lets a doctor record who reviewed the post', async () => {
    current = doctor
    const post = await create('reviewed-by-doctor', { reviewed_by: DOCTOR, reviewed_at: '2026-11-01' })
    expect(post).toMatchObject({ reviewed_by: DOCTOR, reviewed_at: '2026-11-01' })
  })

  it('ignores an editor who claims a doctor reviewed it', async () => {
    current = editor
    const post = await create('editor-claims-review', { reviewed_by: DOCTOR, reviewed_at: '2026-11-01' })
    expect(post).toMatchObject({ reviewed_by: null, reviewed_at: null })
  })

  it('keeps an existing sign-off when an editor saves the post, and stops them changing it', async () => {
    current = doctor
    const post = await create('editor-keeps-review', { reviewed_by: DOCTOR, reviewed_at: '2026-11-01' })
    current = editor
    const res = await savePost({ status: 'idle' } as never, postForm({ id: post.id, slug: post.slug, title: 'Scalp oiling, updated', reviewed_by: OTHER_DOCTOR, reviewed_at: '2026-11-20' }))
    expect(res).toMatchObject({ ok: true })
    expect((await db.select().from(blog_posts).where(eq(blog_posts.id, post.id)))[0]).toMatchObject({
      title: 'Scalp oiling, updated',
      reviewed_by: DOCTOR,
      reviewed_at: '2026-11-01',
    })
  })
})
