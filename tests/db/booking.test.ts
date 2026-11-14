/**
 * Booking guarantees against the local Postgres (pnpm db:start + seeds):
 *  - two simultaneous bookings for one slot: exactly one succeeds (exclusion constraint, 23P01)
 *  - expire_stale_holds() releases an unpaid hold so the slot can be booked again
 *  - reschedule_appointment() is atomic: token hash, fee and payments move; a clash rolls back
 * Every row created here is removed afterwards.
 */
import { afterAll, describe, expect, it } from 'vitest'
import pg from 'pg'

const DB_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const DOCTOR = '11111111-1111-4111-8111-111111111111'
const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, both payment options
const run = `${Date.now().toString(36)}`
const phones: string[] = []

function phone(): string {
  const p = `+9197${String(Date.now() + phones.length * 7919 + Math.floor(Math.random() * 1e4)).slice(-8)}`
  phones.push(p)
  return p
}

async function client() {
  const c = new pg.Client(DB_URL)
  await c.connect()
  return c
}

async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = await client()
  try {
    return (await c.query(text, params)).rows as T[]
  } finally {
    await c.end()
  }
}

/** A random far-future slot (on the 20-minute grid) so suites running in parallel never collide. */
function farSlot(): Date {
  return new Date(Date.UTC(2028, 0, 3, 4, 30) + Math.floor(Math.random() * 20000) * 20 * 60_000)
}

const book = (c: pg.Client, start: Date, name: string, ph: string, payment: 'online' | 'at_clinic', hash: string, holdMinutes = 10) =>
  c.query(
    `select * from public.book_appointment($1, $2, $3, 'in_clinic', $4, $5, '', '', $6, 'online', $7, $8, null, null, 'en')`,
    [DOCTOR, HAIR, start.toISOString(), name, ph, payment, holdMinutes, hash],
  )

afterAll(async () => {
  if (!phones.length) return
  await q(`delete from public.payments where patient_id in (select id from public.patients where phone = any($1))`, [phones])
  await q(`update public.appointments set rescheduled_from = null where patient_id in (select id from public.patients where phone = any($1))`, [phones])
  await q(`delete from public.notification_log where appointment_id in (select a.id from public.appointments a join public.patients p on p.id = a.patient_id where p.phone = any($1))`, [phones])
  await q(`delete from public.appointments where patient_id in (select id from public.patients where phone = any($1))`, [phones])
  await q(`delete from public.patients where phone = any($1)`, [phones])
})

describe('book_appointment', () => {
  it('lets exactly one of two simultaneous bookings for the same slot succeed', async () => {
    const start = farSlot()
    const [a, b] = await Promise.all([client(), client()])
    try {
      const results = await Promise.allSettled([
        book(a, start, 'Race A', phone(), 'at_clinic', `db-${run}-race-a`),
        book(b, start, 'Race B', phone(), 'at_clinic', `db-${run}-race-b`),
      ])
      const ok = results.filter((r) => r.status === 'fulfilled')
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      expect(ok).toHaveLength(1)
      expect(failed).toHaveLength(1)
      // The loser gets 23P01, or 40P01 when Postgres resolves the concurrent exclusion check as a
      // deadlock; the app treats both as "slot just taken" (and retries 40P01 once).
      expect(['23P01', '40P01']).toContain((failed[0].reason as { code?: string }).code)
    } finally {
      await Promise.all([a.end(), b.end()])
    }
  })

  it('blocks overlapping starts through the buffer (block_end), not just identical starts', async () => {
    const start = farSlot()
    const c = await client()
    try {
      await book(c, start, 'Buffer A', phone(), 'at_clinic', `db-${run}-buf-a`)
      // 20 min later overlaps the 5-minute buffer of the first booking.
      await expect(book(c, new Date(start.getTime() + 20 * 60_000), 'Buffer B', phone(), 'at_clinic', `db-${run}-buf-b`)).rejects.toMatchObject({ code: '23P01' })
      // 25 min later is free.
      const { rows } = await book(c, new Date(start.getTime() + 25 * 60_000), 'Buffer C', phone(), 'at_clinic', `db-${run}-buf-c`)
      expect(rows[0].status).toBe('confirmed')
    } finally {
      await c.end()
    }
  })

  it('holds online bookings and expire_stale_holds frees the slot again', async () => {
    const start = farSlot()
    const c = await client()
    try {
      const { rows } = await book(c, start, 'Hold One', phone(), 'online', `db-${run}-hold-1`)
      expect(rows[0].status).toBe('held')
      expect(rows[0].hold_expires_at).not.toBeNull()
      await expect(book(c, start, 'Hold Two', phone(), 'at_clinic', `db-${run}-hold-2`)).rejects.toMatchObject({ code: '23P01' })

      // Let the hold run out, then the cron function releases it.
      await c.query(`update public.appointments set hold_expires_at = now() - interval '1 minute' where id = $1`, [rows[0].id])
      const { rows: expired } = await c.query<{ n: number }>(`select public.expire_stale_holds() as n`)
      expect(expired[0].n).toBeGreaterThanOrEqual(1)
      const { rows: after } = await c.query(`select status from public.appointments where id = $1`, [rows[0].id])
      expect(after[0].status).toBe('expired')

      const { rows: second } = await book(c, start, 'Hold Two', phones[phones.length - 1], 'at_clinic', `db-${run}-hold-3`)
      expect(second[0].status).toBe('confirmed')
    } finally {
      await c.end()
    }
  })
})

describe('reschedule_appointment', () => {
  it('moves the token hash, keeps confirmed status and fee, moves payments; the old row is cancelled', async () => {
    const start = farSlot()
    const c = await client()
    try {
      const ph = phone()
      const { rows } = await book(c, start, 'Mover', ph, 'online', `db-${run}-move`)
      const old = rows[0]
      // Simulate a captured payment and confirmation.
      await c.query(`update public.appointments set status = 'confirmed', hold_expires_at = null, fee_paise = 45000 where id = $1`, [old.id])
      const { rows: pay } = await c.query(
        `insert into public.payments (appointment_id, patient_id, amount_paise, status, provider) values ($1, $2, 45000, 'captured', 'manual') returning id`,
        [old.id, old.patient_id],
      )
      const target = new Date(start.getTime() + 60 * 60_000)
      const { rows: moved } = await c.query(`select * from public.reschedule_appointment($1, $2, 10, null, 'patient')`, [old.id, target.toISOString()])
      const fresh = moved[0]
      expect(fresh.id).not.toBe(old.id)
      expect(fresh.status).toBe('confirmed')
      expect(fresh.manage_token_hash).toBe(`db-${run}-move`)
      expect(fresh.fee_paise).toBe(45000)
      expect(fresh.rescheduled_from).toBe(old.id)
      expect(new Date(fresh.start_at).toISOString()).toBe(target.toISOString())

      const { rows: oldNow } = await c.query(`select status, cancel_reason, manage_token_hash from public.appointments where id = $1`, [old.id])
      expect(oldNow[0]).toMatchObject({ status: 'cancelled', cancel_reason: 'rescheduled', manage_token_hash: null })
      const { rows: payNow } = await c.query(`select appointment_id from public.payments where id = $1`, [pay[0].id])
      expect(payNow[0].appointment_id).toBe(fresh.id)
    } finally {
      await c.end()
    }
  })

  it('rolls back completely when the new time is taken', async () => {
    const start = farSlot()
    const c = await client()
    try {
      const { rows: mine } = await book(c, start, 'Stay Put', phone(), 'at_clinic', `db-${run}-stay`)
      const other = new Date(start.getTime() + 2 * 60 * 60_000)
      await book(c, other, 'Blocker', phone(), 'at_clinic', `db-${run}-blocker`)
      await expect(c.query(`select * from public.reschedule_appointment($1, $2, 10, null, 'patient')`, [mine[0].id, other.toISOString()])).rejects.toMatchObject({ code: '23P01' })
      const { rows } = await c.query(`select status, manage_token_hash from public.appointments where id = $1`, [mine[0].id])
      expect(rows[0]).toMatchObject({ status: 'confirmed', manage_token_hash: `db-${run}-stay` })
    } finally {
      await c.end()
    }
  })

  it('allows moving into a time that overlaps the booking’s own current slot', async () => {
    const start = farSlot()
    const c = await client()
    try {
      const { rows } = await book(c, start, 'Shift', phone(), 'at_clinic', `db-${run}-shift`)
      const target = new Date(start.getTime() + 20 * 60_000) // overlaps its own buffer
      const { rows: moved } = await c.query(`select * from public.reschedule_appointment($1, $2, 10, null, 'staff')`, [rows[0].id, target.toISOString()])
      expect(moved[0].status).toBe('confirmed')
    } finally {
      await c.end()
    }
  })
})
