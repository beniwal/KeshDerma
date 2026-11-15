/**
 * The admin app's day-to-day endpoints (/api/v1/staff/*): who may call what, doctors seeing only
 * their own records, and the front-desk flows end to end (walk-in, arrival, completion, moving,
 * cancelling, desk payments, enquiries, feedback moderation, the messages log).
 */
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { appointments, doctors, enquiries, patients, testimonials, users } from '@/lib/db'
import { isoIn } from '@/lib/db/time'
import { newTotpSecret } from '@/lib/auth/totp'
import { GET as dashboard } from '@/app/api/v1/staff/dashboard/route'
import { GET as listAppointments, POST as createWalkIn } from '@/app/api/v1/staff/appointments/route'
import { GET as appointmentDetail } from '@/app/api/v1/staff/appointments/[id]/route'
import { POST as appointmentStatus } from '@/app/api/v1/staff/appointments/[id]/status/route'
import { POST as cancelAppointment } from '@/app/api/v1/staff/appointments/[id]/cancel/route'
import { POST as rescheduleAppointment } from '@/app/api/v1/staff/appointments/[id]/reschedule/route'
import { PUT as saveNotes } from '@/app/api/v1/staff/appointments/[id]/notes/route'
import { GET as availability } from '@/app/api/v1/staff/availability/route'
import { GET as services } from '@/app/api/v1/staff/services/route'
import { GET as listPatients } from '@/app/api/v1/staff/patients/route'
import { GET as patientDetail, PATCH as updatePatient } from '@/app/api/v1/staff/patients/[id]/route'
import { GET as listEnquiries } from '@/app/api/v1/staff/enquiries/route'
import { GET as enquiryDetail, PATCH as updateEnquiry } from '@/app/api/v1/staff/enquiries/[id]/route'
import { GET as staffMembers } from '@/app/api/v1/staff/staff-members/route'
import { GET as listPayments } from '@/app/api/v1/staff/payments/route'
import { GET as paymentDetail } from '@/app/api/v1/staff/payments/[id]/route'
import { GET as paymentTotals } from '@/app/api/v1/staff/payments/totals/route'
import { POST as deskPayment } from '@/app/api/v1/staff/payments/desk/route'
import { GET as invoiceUrl } from '@/app/api/v1/staff/invoices/[id]/url/route'
import { GET as listFeedback } from '@/app/api/v1/staff/feedback/route'
import { POST as moderate } from '@/app/api/v1/staff/feedback/[id]/moderate/route'
import { GET as listNotifications } from '@/app/api/v1/staff/notifications/route'
import { POST as retryNotification } from '@/app/api/v1/staff/notifications/[id]/retry/route'
import { addStaff, setupAppDb, TEST_PASSWORD } from '../support/app-db'
import { call, signInStaff } from '../support/api'

const db = setupAppDb()
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_DOCTOR_ID = '11111111-1111-4111-8111-222222222222'
db.insert(doctors).values({ id: OTHER_DOCTOR_ID, slug: 'dr-other', name: { en: 'Dr. Other' } }).run()

const ownerSecret = newTotpSecret()
const ownerId = addStaff('owner@staff.test', 'owner', { totpSecret: ownerSecret })
const receptionId = addStaff('reception@staff.test', 'reception')
addStaff('doctor@staff.test', 'doctor', { doctorId: DOCTOR_ID })
addStaff('other-doctor@staff.test', 'doctor', { doctorId: OTHER_DOCTOR_ID })
addStaff('editor@staff.test', 'editor')

const t = { owner: '', reception: '', doctor: '', otherDoctor: '', editor: '' }

beforeAll(async () => {
  t.reception = await signInStaff('reception@staff.test', { password: TEST_PASSWORD })
  t.doctor = await signInStaff('doctor@staff.test', { password: TEST_PASSWORD })
  t.otherDoctor = await signInStaff('other-doctor@staff.test', { password: TEST_PASSWORD })
  t.editor = await signInStaff('editor@staff.test', { password: TEST_PASSWORD })
  t.owner = await signInStaff('owner@staff.test', {
    password: TEST_PASSWORD,
    totpSecret: ownerSecret,
    resetTotpStep: () => db.update(users).set({ totp_last_step: null }).where(eq(users.id, ownerId)).run(),
  })
})

/** Free slot starts for a service, under staff rules. */
async function freeSlots(service = 'hair-consultation'): Promise<string[]> {
  const res = await call(availability, 'GET', `/api/v1/staff/availability?service=${service}&days=30`, { token: t.reception })
  expect(res.status, JSON.stringify(res.error)).toBe(200)
  return res.data.days.flatMap((d: { slots: { start: string; available: boolean }[] }) => d.slots.filter((s) => s.available).map((s) => s.start))
}

let phoneSeq = 0
/** A walk-in booked by reception; returns the appointment id. */
async function walkIn(start: string, extra: Record<string, unknown> = {}) {
  const phone = `+9198765${String(43000 + ++phoneSeq).padStart(5, '0')}`
  const res = await call(createWalkIn, 'POST', '/api/v1/staff/appointments', {
    token: t.reception,
    headers: { 'Idempotency-Key': `walk-in-${phoneSeq}` },
    body: { service: 'hair-consultation', start, name: `Walk In ${phoneSeq}`, phone, notify: false, ...extra },
  })
  expect(res.status, JSON.stringify(res.error)).toBe(201)
  return { id: res.data.appointment_id as string, phone }
}

const get = (handler: typeof appointmentDetail, path: string, token: string, id: string) => call(handler, 'GET', path, { token, params: { id } })

describe('roles', () => {
  it('lets each role call only what the admin panel lets it open', async () => {
    expect((await call(listAppointments, 'GET', '/api/v1/staff/appointments', { token: t.editor })).status).toBe(403)
    expect((await call(dashboard, 'GET', '/api/v1/staff/dashboard', { token: t.editor })).status).toBe(403)
    expect((await call(listFeedback, 'GET', '/api/v1/staff/feedback', { token: t.editor })).status).toBe(200)
    expect((await call(staffMembers, 'GET', '/api/v1/staff/staff-members', { token: t.doctor })).status).toBe(403)
    expect((await call(staffMembers, 'GET', '/api/v1/staff/staff-members', { token: t.reception })).data.length).toBeGreaterThanOrEqual(5)
    const doctorWalkIn = await call(createWalkIn, 'POST', '/api/v1/staff/appointments', {
      token: t.doctor,
      headers: { 'Idempotency-Key': 'doctor-walk-in' },
      body: { service: 'hair-consultation', start: isoIn(60 * 24), name: 'Nope', phone: '+919999999999' },
    })
    expect(doctorWalkIn.status).toBe(403)
  })

  it('lists every service, including hidden ones', async () => {
    const res = await call(services, 'GET', '/api/v1/staff/services', { token: t.reception })
    expect(res.data.map((s: { slug: string }) => s.slug)).toContain('hair-consultation')
    expect(res.data[0]).toHaveProperty('fee_paise')
  })
})

describe('front desk flow', () => {
  it('books a walk-in, marks arrival and completion, and keeps notes', async () => {
    const [start] = await freeSlots()
    const { id } = await walkIn(start)

    // A retry with the same Idempotency-Key returns the same booking.
    const retry = await call(createWalkIn, 'POST', '/api/v1/staff/appointments', {
      token: t.reception,
      headers: { 'Idempotency-Key': `walk-in-${phoneSeq}` },
      body: { service: 'hair-consultation', start, name: `Walk In ${phoneSeq}`, phone: `+9198765${String(43000 + phoneSeq).padStart(5, '0')}`, notify: false },
    })
    expect(retry.data.appointment_id).toBe(id)

    let detail = await get(appointmentDetail, `/api/v1/staff/appointments/${id}`, t.reception, id)
    expect(detail.status).toBe(200)
    expect(detail.data.appointment.status).toBe('confirmed')
    expect(detail.data.actions).toMatchObject({ confirm: false, arrived: true, completed: true, cancel: true, reschedule: true, set_refund_percent: false })
    expect(detail.data.patient_link).toContain('/appointment/')

    const arrived = await call(appointmentStatus, 'POST', `/api/v1/staff/appointments/${id}/status`, { token: t.reception, params: { id }, body: { op: 'arrived' } })
    expect(arrived.data.message).toBe('Marked as arrived.')
    const notes = await call(saveNotes, 'PUT', `/api/v1/staff/appointments/${id}/notes`, { token: t.doctor, params: { id }, body: { internal_notes: 'Mild thinning at the crown.' } })
    expect(notes.status).toBe(200)
    const done = await call(appointmentStatus, 'POST', `/api/v1/staff/appointments/${id}/status`, { token: t.doctor, params: { id }, body: { op: 'completed', request_feedback: false } })
    expect(done.data.message).toBe('Marked as completed.')

    detail = await get(appointmentDetail, `/api/v1/staff/appointments/${id}`, t.reception, id)
    expect(detail.data.appointment).toMatchObject({ status: 'completed', internal_notes: 'Mild thinning at the crown.' })
    expect(detail.data.appointment.arrived_at).toBeTruthy()
    expect(detail.data.actions.cancel).toBe(false)

    const again = await call(appointmentStatus, 'POST', `/api/v1/staff/appointments/${id}/status`, { token: t.reception, params: { id }, body: { op: 'no_show' } })
    expect(again.status).toBe(409)
  })

  it('moves an appointment to a new time, then cancels it (only the owner sets the refund)', async () => {
    const slots = await freeSlots()
    const { id } = await walkIn(slots[1])
    const options = await call(availability, 'GET', `/api/v1/staff/availability?appointment=${id}&days=30`, { token: t.reception })
    expect(options.status).toBe(200)
    const target = options.data.days.flatMap((d: { slots: { start: string; available: boolean }[] }) => d.slots).find((s: { start: string; available: boolean }) => s.available && s.start !== slots[1])
    const moved = await call(rescheduleAppointment, 'POST', `/api/v1/staff/appointments/${id}/reschedule`, { token: t.reception, params: { id }, body: { start: target.start, notify: false } })
    expect(moved.status, JSON.stringify(moved.error)).toBe(200)
    const newId = moved.data.appointment_id
    expect(newId).not.toBe(id)
    const old = await get(appointmentDetail, `/api/v1/staff/appointments/${id}`, t.reception, id)
    expect(old.data.appointment).toMatchObject({ status: 'cancelled', moved_to: { id: newId } })

    const notOwner = await call(cancelAppointment, 'POST', `/api/v1/staff/appointments/${newId}/cancel`, { token: t.reception, params: { id: newId }, body: { refund_percent: 100 } })
    expect(notOwner.status).toBe(403)
    const cancelled = await call(cancelAppointment, 'POST', `/api/v1/staff/appointments/${newId}/cancel`, { token: t.reception, params: { id: newId }, body: { reason: 'Patient called', notify: false } })
    expect(cancelled.status).toBe(200)
    expect(cancelled.data).toMatchObject({ refunded_paise: 0 })
    const twice = await call(cancelAppointment, 'POST', `/api/v1/staff/appointments/${newId}/cancel`, { token: t.reception, params: { id: newId }, body: {} })
    expect(twice.status).toBe(409)
  })

  it('refuses a taken slot', async () => {
    const [start] = (await freeSlots()).slice(2)
    await walkIn(start)
    const res = await call(createWalkIn, 'POST', '/api/v1/staff/appointments', {
      token: t.reception,
      headers: { 'Idempotency-Key': 'taken-slot' },
      body: { service: 'hair-consultation', start, name: 'Second Person', phone: '+919811111111', notify: false },
    })
    expect(res.status).toBe(409)
    expect(res.error?.code).toBe('slot_taken')
  })

  it('lists appointments by day and as a calendar range, and validates the range', async () => {
    const [start] = (await freeSlots()).slice(3)
    const { id } = await walkIn(start)
    const day = new Date(Date.parse(start) + 330 * 60_000).toISOString().slice(0, 10)
    const byDay = await call(listAppointments, 'GET', `/api/v1/staff/appointments?date=${day}`, { token: t.reception })
    expect(byDay.data.map((a: { id: string }) => a.id)).toContain(id)
    expect(byDay.meta).toMatchObject({ page: 1 })
    const range = await call(listAppointments, 'GET', `/api/v1/staff/appointments?from=${day}&to=${day}`, { token: t.reception })
    expect(range.data.map((a: { id: string }) => a.id)).toContain(id)
    const tooLong = await call(listAppointments, 'GET', '/api/v1/staff/appointments?from=2026-01-01&to=2026-02-01', { token: t.reception })
    expect(tooLong.status).toBe(400)
  })
})

describe('doctor scope', () => {
  let othersAppointment: string
  let othersPatient: string

  beforeAll(() => {
    const patient = db.insert(patients).values({ phone: '+919800000777', name: 'Other Doctor Patient' }).returning({ id: patients.id }).get()
    othersPatient = patient.id
    const start = isoIn(60 * 24 * 3)
    const row = db
      .insert(appointments)
      .values({
        doctor_id: OTHER_DOCTOR_ID,
        service_id: '22222222-0000-4000-8000-000000000001',
        patient_id: patient.id,
        mode: 'in_clinic',
        start_at: start,
        end_at: isoIn(20, start),
        block_end: isoIn(25, start),
        status: 'confirmed',
        source: 'phone',
        payment_mode: 'at_clinic',
        fee_paise: 50000,
        locale: 'en',
      })
      .returning({ id: appointments.id })
      .get()
    othersAppointment = row.id
  })

  it("hides another doctor's appointments and patients", async () => {
    expect((await get(appointmentDetail, '', t.doctor, othersAppointment)).status).toBe(404)
    expect((await get(appointmentDetail, '', t.otherDoctor, othersAppointment)).status).toBe(200)
    expect((await get(appointmentDetail, '', t.reception, othersAppointment)).status).toBe(200)
    const status = await call(appointmentStatus, 'POST', '', { token: t.doctor, params: { id: othersAppointment }, body: { op: 'arrived' } })
    expect(status.status).toBe(404)
    const list = await call(listAppointments, 'GET', '/api/v1/staff/appointments?tab=all&page_size=100', { token: t.doctor })
    expect(list.data.map((a: { id: string }) => a.id)).not.toContain(othersAppointment)
    expect((await get(patientDetail, '', t.doctor, othersPatient)).status).toBe(404)
    const patientsList = await call(listPatients, 'GET', '/api/v1/staff/patients?q=Other%20Doctor', { token: t.doctor })
    expect(patientsList.data).toHaveLength(0)
  })
})

describe('patients', () => {
  it('finds a patient by phone, shows their visits, and lets only the front desk edit', async () => {
    const [start] = (await freeSlots()).slice(4)
    const { phone } = await walkIn(start)
    const list = await call(listPatients, 'GET', `/api/v1/staff/patients?q=${phone.slice(-6)}`, { token: t.reception })
    expect(list.data).toHaveLength(1)
    const p = list.data[0]
    expect(p).toMatchObject({ phone, visits: 1 })
    expect(p.next_visit_at).toBe(start)

    const detail = await get(patientDetail, '', t.reception, p.id)
    expect(detail.data.visits).toHaveLength(1)
    expect(detail.data.editable).toBe(true)

    const body = { name: 'Renamed Patient', email: 'renamed@example.com', locale: 'hi', notes: 'Prefers mornings' }
    expect((await call(updatePatient, 'PATCH', '', { token: t.doctor, params: { id: p.id }, body })).status).toBe(403)
    const updated = await call(updatePatient, 'PATCH', '', { token: t.reception, params: { id: p.id }, body })
    expect(updated.data.patient).toMatchObject({ name: 'Renamed Patient', locale: 'hi', notes: 'Prefers mornings' })
  })
})

describe('enquiries', () => {
  let asha: string

  beforeAll(() => {
    asha = db.insert(enquiries).values({ name: 'Asha Verma', phone: '+919811100001', status: 'new', consent: true }).returning({ id: enquiries.id }).get().id
    db.insert(enquiries).values({ name: 'Bharat Singh', phone: '+919811100002', status: 'contacted', consent: true }).run()
  })

  it('lists every status under "all" and searches by name alone', async () => {
    const all = await call(listEnquiries, 'GET', '/api/v1/staff/enquiries?status=all', { token: t.reception })
    expect(all.data.map((e: { name: string }) => e.name)).toEqual(expect.arrayContaining(['Asha Verma', 'Bharat Singh']))
    expect(all.meta.counts).toMatchObject({ new: 1, contacted: 1 })
    const byName = await call(listEnquiries, 'GET', '/api/v1/staff/enquiries?status=all&q=Asha', { token: t.reception })
    expect(byName.data.map((e: { name: string }) => e.name)).toEqual(['Asha Verma'])
  })

  it('changes status and assignee, and refuses an unknown assignee', async () => {
    const res = await call(updateEnquiry, 'PATCH', '', { token: t.reception, params: { id: asha }, body: { status: 'contacted', assigned_to: receptionId } })
    expect(res.data.enquiry).toMatchObject({ status: 'contacted', assigned_to: receptionId, assigned_to_name: 'reception' })
    const bad = await call(updateEnquiry, 'PATCH', '', { token: t.reception, params: { id: asha }, body: { assigned_to: '00000000-0000-4000-8000-000000000000' } })
    expect(bad.status).toBe(400)
    expect((await call(updateEnquiry, 'PATCH', '', { token: t.doctor, params: { id: asha }, body: { status: 'closed' } })).status).toBe(403)
    const view = await get(enquiryDetail, '', t.doctor, asha)
    expect(view.data.can_edit).toBe(false)
  })
})

describe('payments', () => {
  it('records a desk payment once, and shows it in the list, the detail, the totals and the invoice link', async () => {
    const [start] = (await freeSlots()).slice(5)
    const { id } = await walkIn(start)
    const ref = db.select({ ref: appointments.ref }).from(appointments).where(eq(appointments.id, id)).get()!.ref
    const body = { ref, amount_paise: 50000, method: 'cash' }
    const headers = { 'Idempotency-Key': `desk-${ref}` }
    const first = await call(deskPayment, 'POST', '/api/v1/staff/payments/desk', { token: t.reception, body, headers })
    expect(first.status, JSON.stringify(first.error)).toBe(201)
    const replay = await call(deskPayment, 'POST', '/api/v1/staff/payments/desk', { token: t.reception, body, headers })
    expect(replay.data.payment_id).toBe(first.data.payment_id)
    expect((await call(deskPayment, 'POST', '/api/v1/staff/payments/desk', { token: t.doctor, body, headers })).status).toBe(403)

    const list = await call(listPayments, 'GET', `/api/v1/staff/payments?q=${ref}`, { token: t.reception })
    expect(list.data).toHaveLength(1)
    expect(list.data[0]).toMatchObject({ amount_paise: 50000, provider: 'cash', appointment: { ref } })

    const paymentId = first.data.payment_id
    const detail = await get(paymentDetail, '', t.reception, paymentId)
    expect(detail.data.actions.resend_receipt).toBe(true)
    // The appointment is the primary doctor's: they may open it, the other doctor may not.
    expect((await get(paymentDetail, '', t.doctor, paymentId)).status).toBe(200)
    expect((await get(paymentDetail, '', t.otherDoctor, paymentId)).status).toBe(404)

    const totals = await call(paymentTotals, 'GET', '/api/v1/staff/payments/totals', { token: t.reception })
    expect(totals.data.days.reduce((s: number, d: { gross_paise: number }) => s + d.gross_paise, 0)).toBeGreaterThanOrEqual(50000)

    const invoice = detail.data.documents.find((d: { kind: string }) => d.kind === 'invoice')
    expect(invoice).toBeTruthy()
    const url = await get(invoiceUrl, '', t.reception, invoice.id)
    expect(url.data.url).toContain(`/api/invoices/${invoice.id}?t=`)
    expect((await get(invoiceUrl, '', t.otherDoctor, invoice.id)).status).toBe(404)
  })

  it('reports a desk payment for an unknown booking', async () => {
    const res = await call(deskPayment, 'POST', '/api/v1/staff/payments/desk', {
      token: t.reception,
      headers: { 'Idempotency-Key': 'desk-unknown' },
      body: { ref: 'ZZZZ9999', amount_paise: 10000, method: 'upi' },
    })
    expect(res.status).toBe(404)
  })
})

describe('feedback and messages', () => {
  it('approves only with publish consent', async () => {
    const noConsent = db.insert(testimonials).values({ patient_name: 'Nina K', display_name: 'No Consent', body: 'Great', publish_consent: false }).returning({ id: testimonials.id }).get().id
    const withConsent = db.insert(testimonials).values({ patient_name: 'Wasim R', display_name: 'With Consent', body: 'Lovely', publish_consent: true }).returning({ id: testimonials.id }).get().id
    const queue = await call(listFeedback, 'GET', '/api/v1/staff/feedback?status=pending', { token: t.reception })
    expect(queue.data.map((f: { id: string }) => f.id)).toEqual(expect.arrayContaining([noConsent, withConsent]))

    const refused = await call(moderate, 'POST', '', { token: t.reception, params: { id: noConsent }, body: { op: 'approve' } })
    expect(refused.status).toBe(409)
    const approved = await call(moderate, 'POST', '', { token: t.editor, params: { id: withConsent }, body: { op: 'approve' } })
    expect(approved.data.message).toBe('Approved and published.')
    expect(db.select({ status: testimonials.status }).from(testimonials).where(eq(testimonials.id, withConsent)).get()?.status).toBe('approved')
  })

  it('shows the messages log with link tokens masked, and keeps resending to the front desk', async () => {
    const [start] = (await freeSlots()).slice(6)
    await walkIn(start, { notify: true })
    const log = await call(listNotifications, 'GET', '/api/v1/staff/notifications', { token: t.reception })
    expect(log.status).toBe(200)
    expect(log.meta.can_retry).toBe(true)
    const withButton = log.data.find((n: { payload: { buttonUrlSuffix?: string } }) => n.payload.buttonUrlSuffix)
    if (withButton) expect(withButton.payload.buttonUrlSuffix).toMatch(/…$/)
    const doctorLog = await call(listNotifications, 'GET', '/api/v1/staff/notifications', { token: t.doctor })
    expect(doctorLog.meta.can_retry).toBe(false)
    if (log.data[0]) {
      const retry = await call(retryNotification, 'POST', '', { token: t.doctor, params: { id: log.data[0].id } })
      expect(retry.status).toBe(403)
    }
  })

  it("shows today's dashboard to the owner with money, and to the doctor without", async () => {
    const owner = await call(dashboard, 'GET', '/api/v1/staff/dashboard', { token: t.owner })
    expect(owner.status).toBe(200)
    expect(owner.data.money).not.toBeNull()
    const doctor = await call(dashboard, 'GET', '/api/v1/staff/dashboard', { token: t.doctor })
    expect(doctor.data.money).toBeNull()
    expect(Array.isArray(doctor.data.alerts)).toBe(true)
  })
})
