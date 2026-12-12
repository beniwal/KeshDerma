/**
 * The patient app over /api/v1: SMS-code sign-in and sign-up, public clinic data, booking,
 * paying at the clinic instead, cancelling and moving within the policy, privacy between
 * patients, account deletion and the App Review account.
 */
import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app_sessions, appointments, notification_log, otp_challenges, patients, rate_limits } from '@/lib/db'
import { isoIn } from '@/lib/db/time'
import { env } from '@/lib/env'
import { POST as requestCode } from '@/app/api/v1/patient/auth/otp/request/route'
import { POST as verifyCode } from '@/app/api/v1/patient/auth/otp/verify/route'
import { POST as register } from '@/app/api/v1/patient/auth/register/route'
import { DELETE as deleteMe, GET as me, PATCH as updateMe } from '@/app/api/v1/patient/me/route'
import { GET as listMine, POST as book } from '@/app/api/v1/patient/appointments/route'
import { GET as appointment } from '@/app/api/v1/patient/appointments/[id]/route'
import { GET as moveOptions } from '@/app/api/v1/patient/appointments/[id]/availability/route'
import { POST as cancel } from '@/app/api/v1/patient/appointments/[id]/cancel/route'
import { POST as reschedule } from '@/app/api/v1/patient/appointments/[id]/reschedule/route'
import { POST as payAtClinic } from '@/app/api/v1/patient/appointments/[id]/pay-at-clinic/route'
import { GET as clinic } from '@/app/api/v1/public/clinic/route'
import { GET as services } from '@/app/api/v1/public/services/route'
import { GET as serviceSlots } from '@/app/api/v1/public/services/[slug]/availability/route'
import { GET as staffMe } from '@/app/api/v1/staff/me/route'
import { refreshAppSession } from '@/lib/auth/app-sessions'
import { cancelReviewBookings } from '@/lib/api/v1/maintenance'
import { setupAppDb } from '../support/app-db'
import { call, device } from '../support/api'

const db = await setupAppDb()

let ipSeq = 0
const nextIp = () => `203.0.113.${++ipSeq}`

/** Development prints the code instead of sending an SMS; read it from that line. */
function captureCodes() {
  const codes: string[] = []
  const spy = vi.spyOn(console, 'info').mockImplementation((msg: unknown) => {
    const m = /Sign-in code for \+\d+: (\d{6})/.exec(String(msg))
    if (m) codes.push(m[1])
  })
  return { codes, restore: () => spy.mockRestore() }
}

let capture: ReturnType<typeof captureCodes>
beforeEach(() => {
  capture = captureCodes()
})
afterEach(() => {
  capture.restore()
})

/** Signs a patient in (signing up when the number is new). Returns the access and refresh tokens. */
async function signIn(phone: string, name = 'Asha Verma') {
  const ip = nextIp()
  const sent = await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone }, ip })
  expect(sent.status, JSON.stringify(sent.error)).toBe(200)
  const code = capture.codes.at(-1)!
  const verified = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code, device: device() }, ip })
  expect(verified.status, JSON.stringify(verified.error)).toBe(200)
  if (verified.data.status === 'ok') return verified.data.tokens as { access_token: string; refresh_token: string }
  const signedUp = await call(register, 'POST', '/api/v1/patient/auth/register', {
    body: { registration_ticket: verified.data.registration_ticket, name, locale: 'en', device: device() },
    ip,
  })
  expect(signedUp.status).toBe(201)
  return signedUp.data.tokens as { access_token: string; refresh_token: string }
}

/**
 * Whether a slot is far enough ahead to stay outside the cancel and reschedule cutoffs (a few
 * hours by default), so tests that change a booking pass at any time of day.
 */
const pastCutoffs = (start: string) => Date.parse(start) >= Date.now() + 24 * 3_600_000

/** The first free in-clinic slot for a service, under the public rules, a day or more ahead. */
async function freeSlot(slug = 'hair-consultation', skip = 0): Promise<string> {
  const res = await call(serviceSlots, 'GET', `/api/v1/public/services/${slug}/availability?days=30`, { params: { slug } })
  expect(res.status).toBe(200)
  return res.data.days.flatMap((d: { slots: { start: string; available: boolean }[] }) => d.slots.filter((s) => s.available && pastCutoffs(s.start)).map((s) => s.start))[skip]
}

let bookingSeq = 0
async function bookFor(token: string, payment: 'online' | 'at_clinic', skip = 0) {
  const start = await freeSlot('hair-consultation', skip)
  const res = await call(book, 'POST', '/api/v1/patient/appointments', {
    token,
    headers: { 'Idempotency-Key': `patient-book-${++bookingSeq}` },
    body: { service: 'hair-consultation', mode: 'in_clinic', start, payment, consent: true },
  })
  expect(res.status, JSON.stringify(res.error)).toBe(201)
  return res.data as { appointment_id: string; status: string; pay_url: string | null }
}

describe('sign-in by SMS code', () => {
  it('signs up a new number with a code, then signs it in directly next time', async () => {
    const phone = '+919811000001'
    const sent = await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '98110 00001' }, ip: nextIp() })
    expect(sent.data).toEqual({ expires_in: 600, resend_after: 30 })
    const code = capture.codes.at(-1)!
    expect(code).toMatch(/^\d{6}$/)
    // The code is never written to the messages log.
    const logged = (await db.select().from(notification_log).where(eq(notification_log.recipient, phone)).orderBy(asc(notification_log.created_at))).at(-1)!
    expect(logged).toMatchObject({ channel: 'sms', template: 'otp', status: 'skipped' })
    expect(JSON.stringify(logged.payload)).not.toContain(code)

    const wrong = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code: code === '000000' ? '111111' : '000000', device: device() }, ip: nextIp() })
    expect(wrong.error?.code).toBe('invalid_code')
    const verified = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code, device: device() }, ip: nextIp() })
    expect(verified.data.status).toBe('register')
    const signedUp = await call(register, 'POST', '/api/v1/patient/auth/register', {
      body: { registration_ticket: verified.data.registration_ticket, name: 'Asha Verma', email: 'asha@example.com', locale: 'hi', device: device() },
    })
    expect(signedUp.data.patient).toMatchObject({ name: 'Asha Verma', phone, locale: 'hi' })
    const profile = await call(me, 'GET', '/api/v1/patient/me', { token: signedUp.data.tokens.access_token })
    expect(profile.data.email).toBe('asha@example.com')

    // A code works once.
    const reused = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code, device: device() }, ip: nextIp() })
    expect(reused.error?.code).toBe('code_expired')
    // Next time the number is known. (Codes can be re-sent only every 30 seconds: skip the wait.)
    await db.delete(rate_limits)
    expect(await signIn(phone)).toHaveProperty('access_token')
  })

  it('accepts only Indian mobiles, and limits how often codes are sent', async () => {
    const foreign = await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+447700900123' }, ip: nextIp() })
    expect(foreign.status).toBe(422)
    expect(foreign.error?.code).toBe('unsupported_number')
    const ip = nextIp()
    expect((await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+919811000002' }, ip })).status).toBe(200)
    const again = await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+919811000002' }, ip })
    expect(again.status).toBe(429)
    expect(again.headers.get('retry-after')).toBe('30')
  })

  it('stops accepting a code after 5 wrong tries', async () => {
    const phone = '+919811000003'
    await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone }, ip: nextIp() })
    const code = capture.codes.at(-1)!
    const wrongCode = code === '123456' ? '654321' : '123456'
    for (let i = 0; i < 5; i++) await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code: wrongCode, device: device() }, ip: nextIp() })
    const right = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone, code, device: device() }, ip: nextIp() })
    expect(right.error?.code).toBe('code_expired')
  })

  it('signs in a patient who already booked on the website without asking for their name', async () => {
    await db.insert(patients).values({ phone: '+919811000004', name: 'Website Patient' })
    const ip = nextIp()
    await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+919811000004' }, ip })
    const res = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone: '+919811000004', code: capture.codes.at(-1), device: device() }, ip })
    expect(res.data.status).toBe('ok')
    expect(res.data.patient.name).toBe('Website Patient')
  })

  it('lets the App Review number in with its fixed code, without an SMS', async () => {
    env.appReview.phone = '+919999900000'
    env.appReview.otp = '424242'
    try {
      const before = (await db.select().from(notification_log)).length
      expect((await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+919999900000' }, ip: nextIp() })).status).toBe(200)
      expect((await db.select().from(notification_log)).length).toBe(before)
      const res = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone: '+919999900000', code: '424242', device: device() }, ip: nextIp() })
      expect(res.data.status).toBe('register')
    } finally {
      env.appReview.phone = undefined
      env.appReview.otp = undefined
    }
  })

  it('keeps App Review bookings quiet, and cancels them once they are an hour old', async () => {
    const messagesFor = (appointmentId: string) => db.select().from(notification_log).where(eq(notification_log.appointment_id, appointmentId))
    // Side effects run in the background outside a request; give them a moment.
    const settle = () => new Promise((r) => setTimeout(r, 100))

    // A normal booking messages the patient and alerts the front desk.
    const normal = await bookFor((await signIn('+919811000009')).access_token, 'at_clinic', 4)
    await vi.waitFor(async () => expect((await messagesFor(normal.appointment_id)).filter((m) => m.channel === 'whatsapp').length).toBeGreaterThanOrEqual(2), { timeout: 5000 })

    env.appReview.phone = '+919999900000'
    env.appReview.otp = '424242'
    try {
      const ip = nextIp()
      await call(requestCode, 'POST', '/api/v1/patient/auth/otp/request', { body: { phone: '+919999900000' }, ip })
      const verified = await call(verifyCode, 'POST', '/api/v1/patient/auth/otp/verify', { body: { phone: '+919999900000', code: '424242', device: device() }, ip })
      const signedUp = await call(register, 'POST', '/api/v1/patient/auth/register', {
        body: { registration_ticket: verified.data.registration_ticket, name: 'App Review', locale: 'en', device: device() },
        ip,
      })
      const review = await bookFor(signedUp.data.tokens.access_token, 'at_clinic', 5)
      await settle()
      expect((await messagesFor(review.appointment_id)).filter((m) => m.channel !== 'push')).toHaveLength(0)

      // Too new to cancel; an hour later it goes, without messages.
      expect(await cancelReviewBookings()).toBe(0)
      expect(await cancelReviewBookings(Date.now() + 3_601_000)).toBe(1)
      expect((await db.select().from(appointments).where(eq(appointments.id, review.appointment_id)))[0]).toMatchObject({ status: 'cancelled', cancelled_by: 'system' })
      expect((await db.select().from(appointments).where(eq(appointments.id, normal.appointment_id)))[0]?.status).toBe('confirmed')
      await settle()
      expect((await messagesFor(review.appointment_id)).filter((m) => m.channel !== 'push')).toHaveLength(0)
    } finally {
      env.appReview.phone = undefined
      env.appReview.otp = undefined
    }
  })

  it('keeps patient and staff tokens apart', async () => {
    const tokens = await signIn('+919811000005')
    expect((await call(staffMe, 'GET', '/api/v1/staff/me', { token: tokens.access_token })).status).toBe(401)
    // Patients refresh through the same endpoint as staff.
    const refreshed = await refreshAppSession(tokens.refresh_token)
    expect(refreshed.ok).toBe(true)
  })
})

describe('clinic information', () => {
  it('lists bookable services with how each can be paid, in the chosen language', async () => {
    const res = await call(services, 'GET', '/api/v1/public/services?locale=hi')
    const hair = res.data.find((s: { slug: string }) => s.slug === 'hair-consultation')
    // Video consultations can be paid later too (the clinic sends a payment link).
    expect(hair.payment_modes).toEqual({ in_clinic: ['online', 'at_clinic'], video: ['online', 'at_clinic'] })
    const info = await call(clinic, 'GET', '/api/v1/public/clinic')
    expect(info.data).toHaveProperty('address')
    expect(info.data.hours.length).toBeGreaterThan(0)
  })
})

describe('booking and managing appointments', () => {
  it('books with online payment (held, with a pay link), then switches to paying at the clinic', async () => {
    const tokens = await signIn('+919811000010')
    const booked = await bookFor(tokens.access_token, 'online')
    expect(booked.status).toBe('held')
    expect(booked.pay_url).toMatch(/\/en\/pay\/[A-Z0-9]{8}$/)

    const detail = await call(appointment, 'GET', '', { token: tokens.access_token, params: { id: booked.appointment_id } })
    expect(detail.data.actions).toMatchObject({ pay: true, pay_at_clinic: true, cancel: true, reschedule: true })
    expect(detail.data.calendar_url).toContain('/ics')

    const switched = await call(payAtClinic, 'POST', '', { token: tokens.access_token, params: { id: booked.appointment_id } })
    expect(switched.data.status).toBe('confirmed')
    const after = await call(appointment, 'GET', '', { token: tokens.access_token, params: { id: booked.appointment_id } })
    expect(after.data.appointment).toMatchObject({ status: 'confirmed', payment_mode: 'at_clinic' })
    expect(after.data.pay_url).toBeNull()
    const list = await call(listMine, 'GET', '/api/v1/patient/appointments', { token: tokens.access_token })
    expect(list.data.map((a: { id: string }) => a.id)).toContain(booked.appointment_id)
  })

  it('moves and cancels an appointment within the policy, and keeps patients apart', async () => {
    const tokens = await signIn('+919811000011')
    const booked = await bookFor(tokens.access_token, 'at_clinic', 1)
    expect(booked.status).toBe('confirmed')

    const other = await signIn('+919811000012', 'Someone Else')
    expect((await call(appointment, 'GET', '', { token: other.access_token, params: { id: booked.appointment_id } })).status).toBe(404)
    expect((await call(cancel, 'POST', '', { token: other.access_token, params: { id: booked.appointment_id }, body: {} })).status).toBe(404)

    const options = await call(moveOptions, 'GET', '', { token: tokens.access_token, params: { id: booked.appointment_id } })
    const current = (await db.select({ start_at: appointments.start_at }).from(appointments).where(eq(appointments.id, booked.appointment_id)))[0]!.start_at
    const target = options.data.days.flatMap((d: { slots: { start: string; available: boolean }[] }) => d.slots).find((s: { start: string; available: boolean }) => s.available && s.start !== current && pastCutoffs(s.start))
    const moved = await call(reschedule, 'POST', '', { token: tokens.access_token, params: { id: booked.appointment_id }, body: { start: target.start } })
    expect(moved.status, JSON.stringify(moved.error)).toBe(200)
    const cancelled = await call(cancel, 'POST', '', { token: tokens.access_token, params: { id: moved.data.appointment_id }, body: { reason: 'Travelling' } })
    expect(cancelled.status).toBe(200)
    expect(cancelled.data.refunded_paise).toBe(0) // nothing was paid online
  })

  it('refuses online changes after the cutoff', async () => {
    const tokens = await signIn('+919811000013')
    const patient = (await db.select().from(patients).where(eq(patients.phone, '+919811000013')))[0]!
    const start = isoIn(60) // in an hour: past the default cutoffs
    const row = { id: randomUUID() }
    await db.insert(appointments).values({
      id: row.id,
      doctor_id: '11111111-1111-4111-8111-111111111111',
      service_id: '22222222-0000-4000-8000-000000000001',
      patient_id: patient.id,
      mode: 'in_clinic',
      start_at: start,
      end_at: isoIn(20, start),
      block_end: isoIn(25, start),
      status: 'confirmed',
      source: 'online',
      payment_mode: 'at_clinic',
      fee_paise: 50000,
      locale: 'en',
    })
    const res = await call(cancel, 'POST', '', { token: tokens.access_token, params: { id: row.id }, body: {} })
    expect(res.status).toBe(409)
    expect(res.error?.code).toBe('too_late')
    const detail = await call(appointment, 'GET', '', { token: tokens.access_token, params: { id: row.id } })
    expect(detail.data.actions).toMatchObject({ cancel: false, reschedule: false })
  })

  it('updates the profile', async () => {
    const tokens = await signIn('+919811000014')
    const res = await call(updateMe, 'PATCH', '/api/v1/patient/me', { token: tokens.access_token, body: { name: 'Ravi Kumar', locale: 'hi' } })
    expect(res.data).toMatchObject({ name: 'Ravi Kumar', locale: 'hi' })
  })
})

describe('account deletion', () => {
  it('cancels upcoming visits, anonymises the record, signs the phone out and frees the number', async () => {
    const phone = '+919811000020'
    const tokens = await signIn(phone, 'Leaving Patient')
    const booked = await bookFor(tokens.access_token, 'at_clinic', 2)
    const patientId = (await db.select({ id: patients.id }).from(patients).where(eq(patients.phone, phone)))[0]!.id

    const res = await call(deleteMe, 'DELETE', '/api/v1/patient/me', { token: tokens.access_token })
    expect(res.data).toEqual({ deleted: true, cancelled_appointments: 1 })
    const row = (await db.select().from(patients).where(eq(patients.id, patientId)))[0]!
    expect(row).toMatchObject({ name: 'Deleted patient', email: null })
    expect(row.phone).toMatch(/^\+999\d{12}$/)
    expect(row.deleted_at).toBeTruthy()
    // The visit is kept (cancelled), as the clinic's record.
    expect((await db.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, booked.appointment_id)))[0]?.status).toBe('cancelled')
    expect((await call(me, 'GET', '/api/v1/patient/me', { token: tokens.access_token })).error?.code).toBe('session_revoked')
    expect((await db.select().from(app_sessions).where(eq(app_sessions.patient_id, patientId))).every((s) => s.revoked_reason === 'account_deleted')).toBe(true)
    expect(await db.select().from(otp_challenges).where(eq(otp_challenges.phone, phone))).toHaveLength(0)

    // The number can sign up again, as a new patient.
    await db.delete(rate_limits)
    const again = await signIn(phone, 'Back Again')
    const profile = await call(me, 'GET', '/api/v1/patient/me', { token: again.access_token })
    expect(profile.data.id).not.toBe(patientId)
    expect(profile.data.name).toBe('Back Again')
  })
})
