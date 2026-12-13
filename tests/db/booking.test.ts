/**
 * Booking guarantees, against a throwaway MySQL database (tests/support/db.ts):
 *  - one slot, two bookings: exactly one succeeds, even from separate connections at the same time
 *    (the no-overlap rule the procedures check under the doctor lock: bookAppointment,
 *    rescheduleAppointment and confirmAppointmentRow)
 *  - expireStaleHolds() (and any new booking) releases an unpaid hold so the slot can be booked again
 *  - rescheduleAppointment() is atomic: token hash, fee, payments and invoices move; a clash changes nothing
 *  - hitRateLimit() counts hits per key in a fixed window
 */
import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { openDatabase, type DB } from '@/lib/db/connection'
import { DbError, isSlotTaken } from '@/lib/db/errors'
import { bookAppointment, confirmAppointmentRow, expireStaleHolds, hitRateLimit, issueDocument, rescheduleAppointment } from '@/lib/db/procedures'
import { appointments, doctors, invoices, patients, payments, rate_limits } from '@/lib/db/schema'
import { iso, isoIn } from '@/lib/db/time'
import { documentPrefix } from '@/lib/invoices/numbering'
import { createTestDb, errorOf, urlOf } from '../support/db'

const db = await createTestDb()
const DOCTOR = '11111111-1111-4111-8111-111111111111' // 5-minute buffer
const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, ₹500, both payment options

let phones = 0
const phone = () => `+9197000${String(++phones).padStart(5, '0')}`

/** Each test gets its own slot, six hours from any other, on the 20-minute grid. */
let slots = 0
const freshSlot = () => new Date(Date.UTC(2030, 0, 7, 4, 30) + slots++ * 6 * 60 * 60_000)
const minutesAfter = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000)

function book(start: Date, opts: { payment?: 'online' | 'at_clinic'; token?: string | null; conn?: DB; doctorId?: string } = {}) {
  return bookAppointment(
    {
      doctorId: opts.doctorId ?? DOCTOR,
      serviceId: HAIR,
      startAt: start,
      mode: 'in_clinic',
      patientName: 'Test Patient',
      phone: phone(),
      paymentMode: opts.payment ?? 'at_clinic',
      source: 'online',
      holdMinutes: 10,
      tokenHash: opts.token ?? null,
      locale: 'en',
    },
    opts.conn ?? db,
  )
}

/** Insert an appointment directly, bypassing bookAppointment (as an import or an admin fix might). */
async function insertDirect(start: Date, status: 'held' | 'confirmed' | 'cancelled' | 'expired') {
  const patientId = randomUUID()
  await db.insert(patients).values({ id: patientId, phone: phone(), name: 'Direct Insert' })
  const id = randomUUID()
  await db.insert(appointments).values({
    id,
    doctor_id: DOCTOR,
    service_id: HAIR,
    patient_id: patientId,
    start_at: iso(start),
    end_at: isoIn(20, start),
    block_end: isoIn(25, start),
    status,
  })
  return getAppt(id)
}

const getAppt = async (id: string) => (await db.select().from(appointments).where(eq(appointments.id, id)))[0]!
const liveAt = async (start: Date) =>
  (await db.select().from(appointments).where(and(eq(appointments.doctor_id, DOCTOR), eq(appointments.start_at, iso(start))))).filter(
    (a) => a.status === 'held' || a.status === 'confirmed',
  )

it('runs against a throwaway database, never the developer’s', () => {
  const name = (url: string) => new URL(url).pathname.slice(1)
  expect(name(urlOf(db))).toMatch(/^keshderma_t_[0-9a-f]+$/)
  // The app connection the procedures default to (tests/support/setup.ts).
  expect(name(process.env.DATABASE_URL!)).toMatch(/^keshderma_t_[0-9a-f]+$/)
})

describe('bookAppointment', () => {
  it('lets exactly one of two concurrent bookings for the same slot succeed, from separate connections', async () => {
    // Each booking locks the doctor row before checking for overlaps, so the second one waits for
    // the first to commit and then sees its row.
    const start = freshSlot()
    const other = openDatabase(urlOf(db))
    try {
      const outcomes = await Promise.allSettled([db, other].map((conn) => book(start, { conn })))
      expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1)
      const failed = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected')
      expect(failed).toHaveLength(1)
      expect(isSlotTaken(failed[0].reason)).toBe(true)
    } finally {
      await other.$client.end()
    }
    expect(await liveAt(start)).toHaveLength(1)
  })

  it('blocks overlapping starts through the buffer (block_end), not just identical starts', async () => {
    const start = freshSlot()
    const first = await book(start)
    expect(first).toMatchObject({ status: 'confirmed', start_at: iso(start), end_at: isoIn(20, start), block_end: isoIn(25, start) })
    // 20 min later overlaps the 5-minute buffer of the first booking.
    expect(isSlotTaken(await errorOf(() => book(minutesAfter(start, 20))))).toBe(true)
    // 25 min later is free.
    expect((await book(minutesAfter(start, 25))).status).toBe('confirmed')
  })

  it('ignores cancelled and expired rows and other doctors, and refuses to revive a row into a taken slot', async () => {
    // MySQL has no no-overlap trigger: the rule lives in the procedures, which every write that makes
    // a row occupy a slot goes through (booking, rescheduling, confirming).
    const start = freshSlot()
    await book(start)
    expect(isSlotTaken(await errorOf(() => book(minutesAfter(start, 10), { payment: 'online' })))).toBe(true)
    expect(isSlotTaken(await errorOf(() => book(start)))).toBe(true)

    // Cancelled and expired rows don't hold the slot, and another doctor's diary is separate.
    const cancelled = await insertDirect(start, 'cancelled')
    const expired = await insertDirect(start, 'expired')
    const secondId = randomUUID()
    await db.insert(doctors).values({ id: secondId, slug: 'second-doctor', name: { en: 'Second Doctor' } })
    expect((await book(start, { doctorId: secondId })).status).toBe('confirmed')

    // Reviving a cancelled or expired row into a taken slot is refused as well.
    expect(isSlotTaken(await errorOf(() => confirmAppointmentRow({ id: cancelled.id, from: ['cancelled'] }, db)))).toBe(true)
    expect(isSlotTaken(await errorOf(() => confirmAppointmentRow({ id: expired.id, from: ['held', 'expired'] }, db)))).toBe(true)
    expect((await getAppt(cancelled.id)).status).toBe('cancelled')
    expect((await getAppt(expired.id)).status).toBe('expired')
    expect(await liveAt(start)).toHaveLength(1)
  })

  it('holds online bookings, and expireStaleHolds frees the slot again', async () => {
    const start = freshSlot()
    const held = await book(start, { payment: 'online' })
    expect(held.status).toBe('held')
    expect(held.hold_expires_at).not.toBeNull()
    const holdMs = Date.parse(held.hold_expires_at!) - Date.now()
    expect(holdMs).toBeGreaterThan(9 * 60_000)
    expect(holdMs).toBeLessThanOrEqual(10 * 60_000)
    expect(isSlotTaken(await errorOf(() => book(start)))).toBe(true)

    // Let the hold run out, then the cron job releases it.
    await db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id))
    expect(await expireStaleHolds(db)).toBeGreaterThanOrEqual(1)
    expect((await getAppt(held.id)).status).toBe('expired')
    expect((await book(start)).status).toBe('confirmed')
  })

  it('releases an expired hold by itself when someone books that slot before the cron job runs', async () => {
    const start = freshSlot()
    const held = await book(start, { payment: 'online' })
    await db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id))
    expect((await book(start)).status).toBe('confirmed')
    expect((await getAppt(held.id)).status).toBe('expired')
  })

  it('upserts the patient by phone and refuses unknown services or modes the service does not offer', async () => {
    const start = freshSlot()
    const p = phone()
    const base = { doctorId: DOCTOR, serviceId: HAIR, mode: 'in_clinic' as const, phone: p, paymentMode: 'at_clinic' as const, source: 'phone' as const, holdMinutes: 10, tokenHash: null }
    const a = await bookAppointment({ ...base, startAt: start, patientName: 'First Name' }, db)
    const b = await bookAppointment({ ...base, startAt: minutesAfter(start, 60), patientName: 'Second Name' }, db)
    expect(b.patient_id).toBe(a.patient_id)
    expect((await db.select().from(patients).where(eq(patients.phone, p)))[0]?.name).toBe('Second Name')

    const missing = await errorOf(() => bookAppointment({ ...base, serviceId: '00000000-0000-4000-8000-000000000000', startAt: minutesAfter(start, 120), patientName: 'X' }, db))
    expect(missing).toBeInstanceOf(DbError)
    expect((missing as Error).message).toBe('service_not_found')
    // Hair analysis is in-clinic only.
    const video = await errorOf(() =>
      bookAppointment({ ...base, serviceId: '22222222-0000-4000-8000-000000000003', mode: 'video', startAt: minutesAfter(start, 180), patientName: 'X' }, db),
    )
    expect((video as Error).message).toBe('mode_not_offered')
  })
})

describe('patient details on booking', () => {
  const base = { doctorId: DOCTOR, serviceId: HAIR, mode: 'in_clinic' as const, paymentMode: 'at_clinic' as const, source: 'online' as const, holdMinutes: 10, tokenHash: null, locale: 'en' as const }
  const patientFor = async (p: string) => (await db.select().from(patients).where(eq(patients.phone, p)))[0]!

  it('lets staff update an existing patient\'s name and email', async () => {
    const p = phone()
    await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha Verma', phone: p, email: 'asha@example.com' }, db)
    await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha V. Verma', phone: p, email: 'asha.new@example.com', updateContact: true }, db)
    expect(await patientFor(p)).toMatchObject({ name: 'Asha V. Verma', email: 'asha.new@example.com' })
  })

  it('never lets an unverified booking take over a patient\'s contact details', async () => {
    const p = phone()
    const first = await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha Verma', phone: p, email: 'asha@example.com', locale: 'hi' }, db)
    // Someone types Asha's number into the public form with their own name and email.
    const second = await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Attacker', phone: p, email: 'attacker@evil.example', locale: 'en', updateContact: false }, db)
    expect(second.patient_id).toBe(first.patient_id)
    expect(await patientFor(p)).toMatchObject({ name: 'Asha Verma', email: 'asha@example.com', locale: 'hi' })
  })

  it('does not attach an email to a patient who has none', async () => {
    const p = phone()
    await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Ravi Kumar', phone: p, email: null }, db)
    await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Ravi Kumar', phone: p, email: 'attacker@evil.example', updateContact: false }, db)
    expect((await patientFor(p)).email).toBeNull()
  })

  it('still creates a new patient from an unverified booking', async () => {
    const p = phone()
    await bookAppointment({ ...base, startAt: freshSlot(), patientName: 'New Patient', phone: p, email: 'new@example.com', updateContact: false }, db)
    expect(await patientFor(p)).toMatchObject({ name: 'New Patient', email: 'new@example.com' })
  })
})

describe('rescheduleAppointment', () => {
  it('moves the token hash, keeps confirmed status and fee, moves payments and invoices; the old row is cancelled', async () => {
    const start = freshSlot()
    const old = await book(start, { payment: 'online', token: 'db-test-move' })
    // Simulate a captured payment, its invoice and the confirmation.
    await db.update(appointments).set({ status: 'confirmed', hold_expires_at: null, fee_paise: 45000 }).where(eq(appointments.id, old.id))
    const payId = randomUUID()
    await db
      .insert(payments)
      .values({ id: payId, appointment_id: old.id, patient_id: old.patient_id, amount_paise: 45000, status: 'captured', provider: 'manual' })
    const { invoice } = await issueDocument(
      {
        kind: 'invoice',
        series: 'INV',
        fy: '2029-30',
        prefix: documentPrefix('INV', '2029-30'),
        paymentId: payId,
        refundId: null,
        doc: { appointment_id: old.id, patient_id: old.patient_id, seller: {}, bill_to: {}, line_items: [], subtotal_paise: 45000, total_paise: 45000 },
      },
      db,
    )

    const target = minutesAfter(start, 60)
    const fresh = await rescheduleAppointment({ appointmentId: old.id, newStart: target, holdMinutes: 10, cancelledBy: 'patient' }, db)
    expect(fresh.id).not.toBe(old.id)
    expect(fresh).toMatchObject({
      status: 'confirmed',
      hold_expires_at: null,
      manage_token_hash: 'db-test-move',
      fee_paise: 45000,
      rescheduled_from: old.id,
      patient_id: old.patient_id,
      start_at: target.toISOString(),
    })

    expect(await getAppt(old.id)).toMatchObject({ status: 'cancelled', cancel_reason: 'rescheduled', cancelled_by: 'patient', manage_token_hash: null })
    expect((await db.select().from(payments).where(eq(payments.id, payId)))[0]?.appointment_id).toBe(fresh.id)
    expect((await db.select().from(invoices).where(eq(invoices.id, invoice.id)))[0]?.appointment_id).toBe(fresh.id)
  })

  it('changes nothing when the new time is taken, so the patient keeps the original slot', async () => {
    const start = freshSlot()
    const mine = await book(start, { token: 'db-test-stay' })
    const payId = randomUUID()
    await db.insert(payments).values({ id: payId, appointment_id: mine.id, patient_id: mine.patient_id, amount_paise: 50000, status: 'captured' })
    const other = minutesAfter(start, 120)
    await book(other)

    const err = await errorOf(() => rescheduleAppointment({ appointmentId: mine.id, newStart: other, holdMinutes: 10 }, db))
    expect(isSlotTaken(err)).toBe(true)
    expect(await getAppt(mine.id)).toMatchObject({ status: 'confirmed', manage_token_hash: 'db-test-stay', cancel_reason: null, cancelled_at: null })
    expect(await db.select().from(appointments).where(eq(appointments.rescheduled_from, mine.id))).toHaveLength(0)
    expect((await db.select().from(payments).where(eq(payments.id, payId)))[0]?.appointment_id).toBe(mine.id)
    expect(await liveAt(start)).toHaveLength(1)
  })

  it('allows moving into a time that overlaps the booking’s own current slot', async () => {
    const start = freshSlot()
    const mine = await book(start)
    const moved = await rescheduleAppointment({ appointmentId: mine.id, newStart: minutesAfter(start, 20), holdMinutes: 10, cancelledBy: 'staff' }, db)
    expect(moved.status).toBe('confirmed')
    expect(await getAppt(mine.id)).toMatchObject({ status: 'cancelled', cancelled_by: 'staff' })
  })

  it('refuses to move a hold that has run out, and leaves it as it was', async () => {
    const start = freshSlot()
    const held = await book(start, { payment: 'online', token: 'db-test-expired' })
    await db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id))
    const err = await errorOf(() => rescheduleAppointment({ appointmentId: held.id, newStart: minutesAfter(start, 60), holdMinutes: 10 }, db))
    expect(err).toBeInstanceOf(DbError)
    expect((err as Error).message).toBe('hold_expired')
    expect(await getAppt(held.id)).toMatchObject({ status: 'held', manage_token_hash: 'db-test-expired' })
  })
})

describe('hitRateLimit', () => {
  it('allows `max` hits per key in the window, then refuses until a new window starts', async () => {
    const key = 'booking:203.0.113.7'
    const hits: boolean[] = []
    for (let i = 0; i < 3; i++) hits.push(await hitRateLimit(key, 3, 60, db))
    expect(hits).toEqual([true, true, true])
    expect(await hitRateLimit(key, 3, 60, db)).toBe(false)
    expect(await hitRateLimit(key, 3, 60, db)).toBe(false)
    // Other keys have their own counters.
    expect(await hitRateLimit('booking:198.51.100.1', 3, 60, db)).toBe(true)

    // Once the window has passed, counting starts again.
    await db.update(rate_limits).set({ window_start: isoIn(-2) }).where(eq(rate_limits.key, key))
    expect(await hitRateLimit(key, 3, 60, db)).toBe(true)
    expect((await db.select().from(rate_limits).where(eq(rate_limits.key, key)))[0]?.hits).toBe(1)
  })
})
