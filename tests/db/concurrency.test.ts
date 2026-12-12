/**
 * Guarantees that SQLite gave by running one writer at a time, and that MySQL only gives because the
 * procedures lock rows (src/lib/db/procedures.ts). Every test fires its operations truly concurrently
 * (Promise.all) over two separate connection pools to one throwaway database.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { openDatabase, type DB } from '@/lib/db/connection'
import { DbError, isSlotTaken } from '@/lib/db/errors'
import { bookAppointment, confirmAppointmentRow, hitRateLimit, issueDocument, reserveRefund } from '@/lib/db/procedures'
import { appointments, invoices, patients, payments, refunds } from '@/lib/db/schema'
import { iso } from '@/lib/db/time'
import { createTestDb, urlOf } from '../support/db'

const db = await createTestDb()
const other = openDatabase(urlOf(db))
afterAll(() => other.$client.end())

const DOCTOR = '11111111-1111-4111-8111-111111111111' // 5-minute buffer
const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, ₹500, both payment options

let phones = 0
const phone = () => `+9196000${String(++phones).padStart(5, '0')}`
let slots = 0
const freshSlot = () => new Date(Date.UTC(2031, 0, 7, 4, 30) + slots++ * 6 * 60 * 60_000)

/** Runs every task at once and reports each outcome. */
async function race<T>(tasks: (() => Promise<T>)[]) {
  const settled = await Promise.allSettled(tasks.map((t) => t()))
  return {
    ok: settled.filter((r): r is PromiseFulfilledResult<Awaited<T>> => r.status === 'fulfilled').map((r) => r.value),
    errors: settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason as unknown),
  }
}

const book = (start: Date, conn: DB, payment: 'online' | 'at_clinic' = 'at_clinic') =>
  bookAppointment(
    {
      doctorId: DOCTOR,
      serviceId: HAIR,
      startAt: start,
      mode: 'in_clinic',
      patientName: 'Race Patient',
      phone: phone(),
      paymentMode: payment,
      source: 'online',
      holdMinutes: 10,
      tokenHash: null,
    },
    conn,
  )

const liveAt = async (start: Date) =>
  (await db.select().from(appointments).where(and(eq(appointments.doctor_id, DOCTOR), eq(appointments.start_at, iso(start))))).filter(
    (a) => a.status === 'held' || a.status === 'confirmed',
  )

async function capturedPayment(amount: number): Promise<string> {
  const patientId = randomUUID()
  await db.insert(patients).values({ id: patientId, phone: phone(), name: 'Payer' })
  const id = randomUUID()
  await db.insert(payments).values({ id, patient_id: patientId, amount_paise: amount, status: 'captured', provider: 'razorpay' })
  return id
}

describe('concurrent writes', () => {
  it('books one slot once when many bookings race for it', async () => {
    const start = freshSlot()
    const { ok, errors } = await race(Array.from({ length: 6 }, (_, i) => () => book(start, i % 2 ? other : db)))
    expect(ok).toHaveLength(1)
    expect(errors).toHaveLength(5)
    for (const e of errors) expect(isSlotTaken(e)).toBe(true)
    expect(await liveAt(start)).toHaveLength(1)
  })

  it('refuses to revive an expired hold whose time a racing booking takes', async () => {
    const start = freshSlot()
    const hold = await book(start, db, 'online')
    await db.update(appointments).set({ status: 'expired' }).where(eq(appointments.id, hold.id))
    const { ok, errors } = await race<unknown>([
      () => confirmAppointmentRow({ id: hold.id, from: ['held', 'expired'] }, db),
      () => book(start, other),
    ])
    // Either the late payment confirmed the old hold and the booking was refused, or the booking won
    // and confirming the old hold was refused. Never both.
    expect(ok.length + errors.length).toBe(2)
    expect(errors).toHaveLength(1)
    expect(isSlotTaken(errors[0])).toBe(true)
    expect(await liveAt(start)).toHaveLength(1)
  })

  it('never refunds more than was paid when refunds race', async () => {
    const paymentId = await capturedPayment(1000)
    const { ok, errors } = await race(
      Array.from({ length: 4 }, (_, i) => () => reserveRefund({ paymentId, amount: 700, reason: 'race' }, i % 2 ? other : db)),
    )
    expect(ok.filter(Boolean)).toHaveLength(1)
    expect(errors).toHaveLength(3)
    for (const e of errors) expect(e).toEqual(new DbError('invalid', 'refund_exceeds_payment'))
    const rows = await db.select().from(refunds).where(eq(refunds.payment_id, paymentId))
    expect(rows.reduce((n, r) => n + r.amount_paise, 0)).toBe(700)
  })

  it('counts every hit of a rate limit exactly once', async () => {
    const key = `race:${randomUUID()}`
    const { ok, errors } = await race(Array.from({ length: 20 }, (_, i) => () => hitRateLimit(key, 10, 60, i % 2 ? other : db)))
    expect(errors).toHaveLength(0)
    expect(ok.filter((allowed) => allowed)).toHaveLength(10)
  })

  it('numbers concurrent invoices without gaps or duplicates, and issues one per payment', async () => {
    const series = `RACE${slots}`
    const paymentIds = await Promise.all(Array.from({ length: 8 }, () => capturedPayment(500)))
    const doc = { seller: {}, bill_to: {}, line_items: [], subtotal_paise: 500, total_paise: 500 }
    const issue = (paymentId: string, conn: DB) =>
      issueDocument({ kind: 'invoice', series, fy: '2030-31', prefix: `${series}-`, paymentId, refundId: null, doc }, conn)

    // Every payment twice, from both pools at once.
    const { ok, errors } = await race(paymentIds.flatMap((id) => [() => issue(id, db), () => issue(id, other)]))
    expect(errors).toHaveLength(0)
    expect(ok.filter((r) => r.created)).toHaveLength(8)

    const rows = await db.select().from(invoices).where(inArray(invoices.payment_id, paymentIds))
    expect(rows).toHaveLength(8)
    expect(rows.map((r) => r.seq).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(new Set(rows.map((r) => r.payment_id)).size).toBe(8)
  })
})
