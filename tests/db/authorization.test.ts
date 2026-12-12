/**
 * Authorization rules that replaced Postgres row-level security. There is one database connection
 * now, so who may see what is enforced in code (src/lib/auth/staff.ts):
 *  - the permission matrix (PERMISSIONS / can()), checked by requireRole() on every admin page and action
 *  - doctorScope(): doctors see only their own appointments, the patients who booked with them and
 *    the payments for those appointments; other roles see everything they are permitted to open
 *  - needsMfa(): who must pass two-factor before using the admin panel
 *  - signed session cookies: no cookie, or a forged one, means no staff user
 *
 * getStaff()/requireStaff()/requireRole() read cookies and redirect, which needs a Next.js request,
 * so they are covered by the e2e admin suite rather than here.
 */
import { eq, inArray } from 'drizzle-orm'
import { SignJWT } from 'jose'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { can, doctorScope, needsMfa, PERMISSIONS, type Permission, type StaffRole, type StaffUser } from '@/lib/auth/staff'
import { readSession, sessionKey } from '@/lib/auth/session'
import { appointments, doctors, patients, payments, STAFF_ROLES } from '@/lib/db/schema'
import { isoIn } from '@/lib/db/time'
import { createTestDb } from '../support/db'

const db = await createTestDb()
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111'
const FOLLOW_UP = '22222222-0000-4000-8000-000000000006'

const staffUser = (role: StaffRole, doctorId: string | null = null): StaffUser => ({
  id: `aaaaaaaa-0000-4000-8000-00000000000${STAFF_ROLES.indexOf(role) + 1}`,
  email: `${role}@keshderma.local`,
  fullName: role,
  role,
  doctorId,
  aal: 'aal2',
})
const owner = staffUser('owner')
const doctor = staffUser('doctor', DOCTOR_ID)
const reception = staffUser('reception')
const editor = staffUser('editor')

const ALL = Object.keys(PERMISSIONS) as Permission[]

// Two doctors, each with one patient, appointment and payment; plus a patient with no appointment.
async function insertFixture() {
  const otherId = randomUUID()
  await db.insert(doctors).values({ id: otherId, slug: 'authz-other-doctor', name: { en: 'Other Doctor' }, active: false })
  const rows: { patient: string; appointment: string; payment: string }[] = []
  for (const [i, doctorId] of [DOCTOR_ID, otherId].entries()) {
    const ids = { patient: randomUUID(), appointment: randomUUID(), payment: randomUUID() }
    await db.insert(patients).values({ id: ids.patient, phone: `+91981110000${i}`, name: `Patient ${i}` })
    await db.insert(appointments).values({
      id: ids.appointment,
      doctor_id: doctorId,
      service_id: FOLLOW_UP,
      patient_id: ids.patient,
      start_at: isoIn(0, Date.UTC(2031, 0, 6, 5)),
      end_at: isoIn(15, Date.UTC(2031, 0, 6, 5)),
      block_end: isoIn(20, Date.UTC(2031, 0, 6, 5)),
      status: 'confirmed',
    })
    await db.insert(payments).values({ id: ids.payment, appointment_id: ids.appointment, patient_id: ids.patient, amount_paise: 30000, status: 'captured' })
    rows.push(ids)
  }
  const walkInId = randomUUID()
  await db.insert(patients).values({ id: walkInId, phone: '+919811100009', name: 'No appointment yet' })
  return { fixture: rows, walkIn: { id: walkInId } }
}
const {
  fixture: [own, others],
  walkIn,
} = await insertFixture()

describe('permission matrix', () => {
  // The full table, so any change to who can open what is deliberate.
  const MATRIX: Record<StaffRole, Permission[]> = {
    owner: ALL,
    doctor: ['dashboard', 'appointments', 'patients', 'schedule', 'scheduleEdit', 'payments', 'content', 'contentReview', 'feedback', 'results', 'enquiries', 'notifications'],
    reception: ['dashboard', 'appointments', 'patients', 'schedule', 'services', 'payments', 'paymentsEdit', 'feedback', 'enquiries', 'enquiriesEdit', 'notifications'],
    editor: ['content', 'feedback'],
  }

  it.each(STAFF_ROLES)('grants %s exactly its sections', (role) => {
    expect(ALL.filter((p) => can({ role }, p)).sort()).toEqual([...MATRIX[role]].sort())
  })

  it('lists only real roles, and the owner in every permission', () => {
    for (const [permission, roles] of Object.entries(PERMISSIONS)) {
      expect(roles, permission).toContain('owner')
      for (const role of roles) expect(STAFF_ROLES, permission).toContain(role)
    }
  })

  it('doctors read enquiries but cannot change them, and cannot open settings or the audit log', () => {
    expect(can(doctor, 'enquiries')).toBe(true)
    expect(can(doctor, 'enquiriesEdit')).toBe(false)
    expect(can(doctor, 'settings')).toBe(false) // the audit log lives under settings
    expect(can(doctor, 'refunds')).toBe(false)
    expect(can(doctor, 'paymentsEdit')).toBe(false)
  })

  it('reception cannot refund, change settings or edit services', () => {
    expect(can(reception, 'refunds')).toBe(false)
    expect(can(reception, 'settings')).toBe(false)
    expect(can(reception, 'servicesEdit')).toBe(false)
    expect(can(reception, 'paymentsEdit')).toBe(true)
  })

  it('editors cannot open patients, appointments, payments, enquiries or before/after cases', () => {
    for (const p of ['dashboard', 'patients', 'appointments', 'schedule', 'payments', 'enquiries', 'results', 'notifications', 'settings'] as const) {
      expect(can(editor, p), p).toBe(false)
    }
    // Only the doctor (or owner) signs off medical copy.
    expect(can(editor, 'contentReview')).toBe(false)
  })
})

describe('doctorScope', () => {
  it('limits doctors to their own records; other roles are not scoped', () => {
    expect(doctorScope(doctor)).toEqual({ doctorId: DOCTOR_ID })
    expect(doctorScope(owner)).toBeNull()
    expect(doctorScope(reception)).toBeNull()
    expect(doctorScope(editor)).toBeNull()
  })

  // The list queries apply the scope like this (appointments by doctor; patients and payments through them).
  async function visible(user: Pick<StaffUser, 'role' | 'doctorId'>) {
    const scope = doctorScope(user)
    const theirs = scope && db.select({ id: appointments.id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId))
    const theirPatients = scope && db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId))
    return {
      appointments: (await db.select({ id: appointments.id }).from(appointments).where(theirs ? inArray(appointments.id, theirs) : undefined)).map((r) => r.id),
      patients: (await db.select({ id: patients.id }).from(patients).where(theirPatients ? inArray(patients.id, theirPatients) : undefined)).map((r) => r.id),
      payments: (await db.select({ id: payments.id }).from(payments).where(theirs ? inArray(payments.appointment_id, theirs) : undefined)).map((r) => r.id),
    }
  }

  it('a doctor sees only their own appointments, patients and payments', async () => {
    expect(await visible(doctor)).toEqual({ appointments: [own.appointment], patients: [own.patient], payments: [own.payment] })
  })

  it('reception (and the owner) see every doctor’s records', async () => {
    for (const user of [reception, owner]) {
      const v = await visible(user)
      expect(v.appointments).toEqual(expect.arrayContaining([own.appointment, others.appointment]))
      expect(v.patients).toEqual(expect.arrayContaining([own.patient, others.patient, walkIn.id]))
      expect(v.payments).toEqual(expect.arrayContaining([own.payment, others.payment]))
    }
  })

  it('a doctor login without a linked doctor profile sees nothing', async () => {
    expect(await visible(staffUser('doctor', null))).toEqual({ appointments: [], patients: [], payments: [] })
  })
})

describe('needsMfa', () => {
  const withFactor = (user: StaffUser, hasVerifiedFactor: boolean, aal: StaffUser['aal'] = 'aal1') => ({ ...user, aal, hasVerifiedFactor })

  it('makes the owner set up two-factor, and anyone with a factor verify it each session', async () => {
    expect(await needsMfa(withFactor(owner, false))).toBe('enroll')
    expect(await needsMfa(withFactor(owner, true))).toBe('verify')
    expect(await needsMfa(withFactor(reception, true))).toBe('verify')
  })

  it('lets other roles in without a factor, and a verified (aal2) session through', async () => {
    for (const user of [doctor, reception, editor]) expect(await needsMfa(withFactor(user, false))).toBeNull()
    expect(await needsMfa(withFactor(owner, true, 'aal2'))).toBeNull()
  })
})

describe('staff sessions', () => {
  const sign = (payload: Record<string, unknown>, key = sessionKey()) =>
    new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(key)

  it('anonymous visitors (no cookie) have no session', async () => {
    expect(await readSession(undefined)).toBeNull()
    expect(await readSession('')).toBeNull()
  })

  it('rejects forged, tampered or malformed tokens', async () => {
    expect(await readSession('not-a-token')).toBeNull()
    expect(await readSession(await sign({ uid: owner.id, aal: 'aal2' }, new TextEncoder().encode('someone-elses-secret')))).toBeNull()
    const valid = await sign({ uid: owner.id, aal: 'aal1' })
    const [header, , signature] = valid.split('.')
    const raised = Buffer.from(JSON.stringify({ uid: owner.id, aal: 'aal2' })).toString('base64url')
    expect(await readSession(`${header}.${raised}.${signature}`)).toBeNull()
    expect(await readSession(await sign({ uid: owner.id, aal: 'admin' }))).toBeNull()
    expect(await readSession(await sign({ aal: 'aal2' }))).toBeNull()
  })

  it('accepts a token signed with the session key', async () => {
    expect(await readSession(await sign({ uid: owner.id, aal: 'aal2' }))).toMatchObject({ uid: owner.id, aal: 'aal2' })
  })
})
