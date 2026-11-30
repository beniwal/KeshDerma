/**
 * Booking guarantees, against a throwaway SQLite database (tests/support/db.ts):
 *  - one slot, two bookings: exactly one succeeds, even from separate connections
 *    (the appointments_no_overlap trigger, through bookAppointment and through direct writes)
 *  - expireStaleHolds() (and any new booking) releases an unpaid hold so the slot can be booked again
 *  - rescheduleAppointment() is atomic: token hash, fee, payments and invoices move; a clash changes nothing
 *  - hitRateLimit() counts hits per key in a fixed window
 */
import { and, eq } from 'drizzle-orm'
import os from 'node:os'
import { describe, expect, it } from 'vitest'
import { DB_FILE, openDatabase, type DB } from '@/lib/db/connection'
import { DbError, isSlotTaken } from '@/lib/db/errors'
import { bookAppointment, expireStaleHolds, hitRateLimit, issueDocument, rescheduleAppointment } from '@/lib/db/procedures'
import { appointments, doctors, invoices, patients, payments, rate_limits } from '@/lib/db/schema'
import { iso, isoIn } from '@/lib/db/time'
import { documentPrefix } from '@/lib/invoices/numbering'
import { createTestDb, errorOf } from '../support/db'

const db = createTestDb()
const DOCTOR = '11111111-1111-4111-8111-111111111111' // 5-minute buffer
const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, ₹500, both payment options

let phones = 0
const phone = () => `+9197000${String(++phones).padStart(5, '0')}`

/** Each test gets its own slot, six hours from any other, on the 20-minute grid. */
let slots = 0
const freshSlot = () => new Date(Date.UTC(2030, 0, 7, 4, 30) + slots++ * 6 * 60 * 60_000)
const minutesAfter = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000)

function book(start: Date, opts: { payment?: 'online' | 'at_clinic'; token?: string | null; conn?: DB } = {}) {
  return bookAppointment(
    {
      doctorId: DOCTOR,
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

/** Insert an appointment directly, bypassing bookAppointment (as an admin edit or a bug might). */
function insertDirect(start: Date, status: 'held' | 'confirmed' | 'cancelled' | 'expired', doctorId = DOCTOR) {
  const patient = db.insert(patients).values({ phone: phone(), name: 'Direct Insert' }).returning().get()
  return db
    .insert(appointments)
    .values({
      doctor_id: doctorId,
      service_id: HAIR,
      patient_id: patient.id,
      start_at: iso(start),
      end_at: isoIn(20, start),
      block_end: isoIn(25, start),
      status,
    })
    .returning()
    .get()
}

const getAppt = (id: string) => db.select().from(appointments).where(eq(appointments.id, id)).get()!
const liveAt = (start: Date) =>
  db
    .select()
    .from(appointments)
    .where(and(eq(appointments.doctor_id, DOCTOR), eq(appointments.start_at, iso(start))))
    .all()
    .filter((a) => a.status === 'held' || a.status === 'confirmed')

it('runs against a temporary database, never the developer’s data/keshderma.db', () => {
  expect(db.$client.name.startsWith(os.tmpdir())).toBe(true)
  expect(DB_FILE.startsWith(os.tmpdir())).toBe(true) // the app connection the procedures default to
})

describe('bookAppointment', () => {
  it('lets exactly one of two bookings for the same slot succeed, even from separate connections', () => {
    // SQLite serialises writers (each booking is a BEGIN IMMEDIATE transaction), so the second
    // booking always sees the first one; the trigger refuses it.
    const start = freshSlot()
    const other = openDatabase(db.$client.name)
    try {
      const outcomes = [db, other].map((conn) => {
        try {
          return { booked: book(start, { conn }) }
        } catch (error) {
          return { error }
        }
      })
      expect(outcomes.filter((o) => 'booked' in o)).toHaveLength(1)
      const failed = outcomes.filter((o) => 'error' in o)
      expect(failed).toHaveLength(1)
      expect(isSlotTaken(failed[0].error)).toBe(true)
    } finally {
      other.$client.close()
    }
    expect(liveAt(start)).toHaveLength(1)
  })

  it('blocks overlapping starts through the buffer (block_end), not just identical starts', () => {
    const start = freshSlot()
    const first = book(start)
    expect(first).toMatchObject({ status: 'confirmed', start_at: iso(start), end_at: isoIn(20, start), block_end: isoIn(25, start) })
    // 20 min later overlaps the 5-minute buffer of the first booking.
    expect(isSlotTaken(errorOf(() => book(minutesAfter(start, 20))))).toBe(true)
    // 25 min later is free.
    expect(book(minutesAfter(start, 25)).status).toBe('confirmed')
  })

  it('refuses overlapping direct inserts and updates too (the trigger, not only the procedure)', () => {
    const start = freshSlot()
    insertDirect(start, 'confirmed')
    expect(isSlotTaken(errorOf(() => insertDirect(minutesAfter(start, 10), 'held')))).toBe(true)
    expect(isSlotTaken(errorOf(() => insertDirect(start, 'confirmed')))).toBe(true)

    // Cancelled and expired rows don't hold the slot, and another doctor's diary is separate.
    const cancelled = insertDirect(start, 'cancelled')
    insertDirect(start, 'expired')
    const second = db.insert(doctors).values({ slug: 'second-doctor', name: { en: 'Second Doctor' } }).returning().get()
    expect(insertDirect(start, 'confirmed', second.id).status).toBe('confirmed')

    // Reviving a cancelled row into a taken slot is refused as well.
    expect(isSlotTaken(errorOf(() => db.update(appointments).set({ status: 'confirmed' }).where(eq(appointments.id, cancelled.id)).run()))).toBe(true)
    expect(getAppt(cancelled.id).status).toBe('cancelled')
    expect(liveAt(start)).toHaveLength(1)
  })

  it('holds online bookings, and expireStaleHolds frees the slot again', () => {
    const start = freshSlot()
    const held = book(start, { payment: 'online' })
    expect(held.status).toBe('held')
    expect(held.hold_expires_at).not.toBeNull()
    const holdMs = Date.parse(held.hold_expires_at!) - Date.now()
    expect(holdMs).toBeGreaterThan(9 * 60_000)
    expect(holdMs).toBeLessThanOrEqual(10 * 60_000)
    expect(isSlotTaken(errorOf(() => book(start)))).toBe(true)

    // Let the hold run out, then the cron job releases it.
    db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id)).run()
    expect(expireStaleHolds(db)).toBeGreaterThanOrEqual(1)
    expect(getAppt(held.id).status).toBe('expired')
    expect(book(start).status).toBe('confirmed')
  })

  it('releases an expired hold by itself when someone books that slot before the cron job runs', () => {
    const start = freshSlot()
    const held = book(start, { payment: 'online' })
    db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id)).run()
    expect(book(start).status).toBe('confirmed')
    expect(getAppt(held.id).status).toBe('expired')
  })

  it('upserts the patient by phone and refuses unknown services or modes the service does not offer', () => {
    const start = freshSlot()
    const p = phone()
    const base = { doctorId: DOCTOR, serviceId: HAIR, mode: 'in_clinic' as const, phone: p, paymentMode: 'at_clinic' as const, source: 'phone' as const, holdMinutes: 10, tokenHash: null }
    const a = bookAppointment({ ...base, startAt: start, patientName: 'First Name' }, db)
    const b = bookAppointment({ ...base, startAt: minutesAfter(start, 60), patientName: 'Second Name' }, db)
    expect(b.patient_id).toBe(a.patient_id)
    expect(db.select().from(patients).where(eq(patients.phone, p)).get()?.name).toBe('Second Name')

    const missing = errorOf(() => bookAppointment({ ...base, serviceId: '00000000-0000-4000-8000-000000000000', startAt: minutesAfter(start, 120), patientName: 'X' }, db))
    expect(missing).toBeInstanceOf(DbError)
    expect((missing as Error).message).toBe('service_not_found')
    // Hair analysis is in-clinic only.
    const video = errorOf(() =>
      bookAppointment({ ...base, serviceId: '22222222-0000-4000-8000-000000000003', mode: 'video', startAt: minutesAfter(start, 180), patientName: 'X' }, db),
    )
    expect((video as Error).message).toBe('mode_not_offered')
  })
})

describe('patient details on booking', () => {
  const base = { doctorId: DOCTOR, serviceId: HAIR, mode: 'in_clinic' as const, paymentMode: 'at_clinic' as const, source: 'online' as const, holdMinutes: 10, tokenHash: null, locale: 'en' as const }
  const patientFor = (p: string) => db.select().from(patients).where(eq(patients.phone, p)).get()!

  it('lets staff update an existing patient\'s name and email', () => {
    const p = phone()
    bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha Verma', phone: p, email: 'asha@example.com' }, db)
    bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha V. Verma', phone: p, email: 'asha.new@example.com', updateContact: true }, db)
    expect(patientFor(p)).toMatchObject({ name: 'Asha V. Verma', email: 'asha.new@example.com' })
  })

  it('never lets an unverified booking take over a patient\'s contact details', () => {
    const p = phone()
    const first = bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Asha Verma', phone: p, email: 'asha@example.com', locale: 'hi' }, db)
    // Someone types Asha's number into the public form with their own name and email.
    const second = bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Attacker', phone: p, email: 'attacker@evil.example', locale: 'en', updateContact: false }, db)
    expect(second.patient_id).toBe(first.patient_id)
    expect(patientFor(p)).toMatchObject({ name: 'Asha Verma', email: 'asha@example.com', locale: 'hi' })
  })

  it('does not attach an email to a patient who has none', () => {
    const p = phone()
    bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Ravi Kumar', phone: p, email: null }, db)
    bookAppointment({ ...base, startAt: freshSlot(), patientName: 'Ravi Kumar', phone: p, email: 'attacker@evil.example', updateContact: false }, db)
    expect(patientFor(p).email).toBeNull()
  })

  it('still creates a new patient from an unverified booking', () => {
    const p = phone()
    bookAppointment({ ...base, startAt: freshSlot(), patientName: 'New Patient', phone: p, email: 'new@example.com', updateContact: false }, db)
    expect(patientFor(p)).toMatchObject({ name: 'New Patient', email: 'new@example.com' })
  })
})

describe('rescheduleAppointment', () => {
  it('moves the token hash, keeps confirmed status and fee, moves payments and invoices; the old row is cancelled', () => {
    const start = freshSlot()
    const old = book(start, { payment: 'online', token: 'db-test-move' })
    // Simulate a captured payment, its invoice and the confirmation.
    db.update(appointments).set({ status: 'confirmed', hold_expires_at: null, fee_paise: 45000 }).where(eq(appointments.id, old.id)).run()
    const pay = db
      .insert(payments)
      .values({ appointment_id: old.id, patient_id: old.patient_id, amount_paise: 45000, status: 'captured', provider: 'manual' })
      .returning()
      .get()
    const { invoice } = issueDocument(
      {
        kind: 'invoice',
        series: 'INV',
        fy: '2029-30',
        prefix: documentPrefix('INV', '2029-30'),
        paymentId: pay.id,
        refundId: null,
        doc: { appointment_id: old.id, patient_id: old.patient_id, seller: {}, bill_to: {}, line_items: [], subtotal_paise: 45000, total_paise: 45000 },
      },
      db,
    )

    const target = minutesAfter(start, 60)
    const fresh = rescheduleAppointment({ appointmentId: old.id, newStart: target, holdMinutes: 10, cancelledBy: 'patient' }, db)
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

    expect(getAppt(old.id)).toMatchObject({ status: 'cancelled', cancel_reason: 'rescheduled', cancelled_by: 'patient', manage_token_hash: null })
    expect(db.select().from(payments).where(eq(payments.id, pay.id)).get()?.appointment_id).toBe(fresh.id)
    expect(db.select().from(invoices).where(eq(invoices.id, invoice.id)).get()?.appointment_id).toBe(fresh.id)
  })

  it('changes nothing when the new time is taken, so the patient keeps the original slot', () => {
    const start = freshSlot()
    const mine = book(start, { token: 'db-test-stay' })
    const pay = db.insert(payments).values({ appointment_id: mine.id, patient_id: mine.patient_id, amount_paise: 50000, status: 'captured' }).returning().get()
    const other = minutesAfter(start, 120)
    book(other)

    const err = errorOf(() => rescheduleAppointment({ appointmentId: mine.id, newStart: other, holdMinutes: 10 }, db))
    expect(isSlotTaken(err)).toBe(true)
    expect(getAppt(mine.id)).toMatchObject({ status: 'confirmed', manage_token_hash: 'db-test-stay', cancel_reason: null, cancelled_at: null })
    expect(db.select().from(appointments).where(eq(appointments.rescheduled_from, mine.id)).all()).toHaveLength(0)
    expect(db.select().from(payments).where(eq(payments.id, pay.id)).get()?.appointment_id).toBe(mine.id)
    expect(liveAt(start)).toHaveLength(1)
  })

  it('allows moving into a time that overlaps the booking’s own current slot', () => {
    const start = freshSlot()
    const mine = book(start)
    const moved = rescheduleAppointment({ appointmentId: mine.id, newStart: minutesAfter(start, 20), holdMinutes: 10, cancelledBy: 'staff' }, db)
    expect(moved.status).toBe('confirmed')
    expect(getAppt(mine.id)).toMatchObject({ status: 'cancelled', cancelled_by: 'staff' })
  })

  it('refuses to move a hold that has run out, and leaves it as it was', () => {
    const start = freshSlot()
    const held = book(start, { payment: 'online', token: 'db-test-expired' })
    db.update(appointments).set({ hold_expires_at: isoIn(-1) }).where(eq(appointments.id, held.id)).run()
    const err = errorOf(() => rescheduleAppointment({ appointmentId: held.id, newStart: minutesAfter(start, 60), holdMinutes: 10 }, db))
    expect(err).toBeInstanceOf(DbError)
    expect((err as Error).message).toBe('hold_expired')
    expect(getAppt(held.id)).toMatchObject({ status: 'held', manage_token_hash: 'db-test-expired' })
  })
})

describe('hitRateLimit', () => {
  it('allows `max` hits per key in the window, then refuses until a new window starts', () => {
    const key = 'booking:203.0.113.7'
    expect([1, 2, 3].map(() => hitRateLimit(key, 3, 60, db))).toEqual([true, true, true])
    expect(hitRateLimit(key, 3, 60, db)).toBe(false)
    expect(hitRateLimit(key, 3, 60, db)).toBe(false)
    // Other keys have their own counters.
    expect(hitRateLimit('booking:198.51.100.1', 3, 60, db)).toBe(true)

    // Once the window has passed, counting starts again.
    db.update(rate_limits).set({ window_start: isoIn(-2) }).where(eq(rate_limits.key, key)).run()
    expect(hitRateLimit(key, 3, 60, db)).toBe(true)
    expect(db.select().from(rate_limits).where(eq(rate_limits.key, key)).get()?.hits).toBe(1)
  })
})
