/**
 * Money guarantees, against a throwaway MySQL database (tests/support/db.ts):
 *  - refunds can never add up to more than the payment (reserveRefund, also across connections at once)
 *  - syncPaymentRefunds derives refunded_paise and the payment status from the refunds
 *  - invoice and credit-note numbers are consecutive with no gaps, one invoice per payment and one
 *    credit note per refund (issueDocument plus the functional unique indexes)
 *  - recordPaymentFailure counts each provider attempt once and never downgrades a payment
 */
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '@/lib/db/connection'
import { DbError, errorMessage, isCheckViolation, isUniqueViolation } from '@/lib/db/errors'
import { issueDocument, recordPaymentFailure, reserveRefund, syncPaymentRefunds, type IssueDocumentInput } from '@/lib/db/procedures'
import { document_counters, invoices, payments, refunds } from '@/lib/db/schema'
import { documentPrefix, type DocumentSeries } from '@/lib/invoices/numbering'
import { createTestDb, errorOf, urlOf } from '../support/db'

const db = await createTestDb()

type PaymentStatus = typeof payments.$inferSelect.status

async function newPayment(amount = 50000, status: PaymentStatus = 'captured', extra: Partial<typeof payments.$inferInsert> = {}) {
  const id = randomUUID()
  await db.insert(payments).values({ id, amount_paise: amount, status, ...extra })
  return getPayment(id)
}

const getPayment = async (id: string) => (await db.select().from(payments).where(eq(payments.id, id)))[0]!
const ruleOf = (e: unknown) => (e instanceof DbError ? e.message : `not a DbError: ${String(e)}`)

describe('reserveRefund', () => {
  it('lets partial refunds add up to the payment, never beyond it', async () => {
    const pay = await newPayment(50000)
    expect((await reserveRefund({ paymentId: pay.id, amount: 30000, reason: 'part 1' }, db))?.amount_paise).toBe(30000)
    expect(ruleOf(await errorOf(() => reserveRefund({ paymentId: pay.id, amount: 30000, reason: 'too much' }, db)))).toBe('refund_exceeds_payment')
    expect((await reserveRefund({ paymentId: pay.id, amount: 20000, reason: 'part 2' }, db))?.amount_paise).toBe(20000)
    expect(ruleOf(await errorOf(() => reserveRefund({ paymentId: pay.id, amount: 1, reason: 'one more paisa' }, db)))).toBe('refund_exceeds_payment')

    const rows = await db.select().from(refunds).where(eq(refunds.payment_id, pay.id))
    expect(rows.map((r) => r.amount_paise).sort()).toEqual([20000, 30000])
    expect(rows.every((r) => r.status === 'pending')).toBe(true)
  })

  it('tops up to a target total (e.g. a 50% cancellation refund) and returns null when nothing is left', async () => {
    const pay = await newPayment(50000)
    expect((await reserveRefund({ paymentId: pay.id, targetTotal: 25000, reason: '50%' }, db))?.amount_paise).toBe(25000)
    // A second click on the same cancellation refunds nothing more.
    expect(await reserveRefund({ paymentId: pay.id, targetTotal: 25000, reason: '50% again' }, db)).toBeNull()
    // A target above the payment is capped at the payment.
    expect((await reserveRefund({ paymentId: pay.id, targetTotal: 999999, reason: 'full' }, db))?.amount_paise).toBe(25000)
    expect(await reserveRefund({ paymentId: pay.id, targetTotal: 50000, reason: 'full again' }, db)).toBeNull()
    expect(await reserveRefund({ paymentId: pay.id, amount: 0, reason: 'zero' }, db)).toBeNull()
  })

  it('does not count failed refunds, so the amount can be refunded again', async () => {
    const pay = await newPayment(50000)
    const first = (await reserveRefund({ paymentId: pay.id, amount: 50000, reason: 'full' }, db))!
    await db.update(refunds).set({ status: 'failed' }).where(eq(refunds.id, first.id))
    expect((await reserveRefund({ paymentId: pay.id, amount: 50000, reason: 'retry' }, db))?.amount_paise).toBe(50000)
  })

  it('never over-refunds when two connections refund the same payment at the same time', async () => {
    const pay = await newPayment(50000)
    const other = openDatabase(urlOf(db))
    try {
      const [a, b, c] = await Promise.allSettled([
        reserveRefund({ paymentId: pay.id, amount: 50000, reason: 'click 1' }, db),
        reserveRefund({ paymentId: pay.id, amount: 50000, reason: 'click 2' }, other),
        reserveRefund({ paymentId: pay.id, targetTotal: 50000, reason: 'click 3' }, other),
      ])
      // Exactly one click reserves the full amount; the explicit amount that comes too late is
      // refused, and the target total finds nothing left (or, if it runs first, reserves it all).
      const reserved = [a, b, c].filter((r) => r.status === 'fulfilled' && r.value !== null)
      expect(reserved).toHaveLength(1)
      for (const r of [a, b]) if (r.status === 'rejected') expect(ruleOf(r.reason)).toBe('refund_exceeds_payment')
      expect(c.status).toBe('fulfilled')
    } finally {
      await other.$client.end()
    }
    expect(await db.select().from(refunds).where(eq(refunds.payment_id, pay.id))).toHaveLength(1)
  })

  it('refuses payments that were not captured, and unknown payments', async () => {
    for (const status of ['created', 'authorized', 'failed', 'refunded', 'cancelled'] as const) {
      const pay = await newPayment(50000, status)
      expect(ruleOf(await errorOf(() => reserveRefund({ paymentId: pay.id, amount: 100, reason: status }, db))), status).toBe('payment_not_refundable')
    }
    expect(ruleOf(await errorOf(() => reserveRefund({ paymentId: '00000000-0000-4000-8000-000000000000', amount: 100, reason: 'x' }, db)))).toBe('payment_not_found')
  })

  it('keeps amounts positive at the table level too (CHECK constraints)', async () => {
    const pay = await newPayment(50000)
    expect(isCheckViolation(await errorOf(() => db.insert(refunds).values({ payment_id: pay.id, amount_paise: 0 })), 'refunds_amount')).toBe(true)
    expect(isCheckViolation(await errorOf(() => newPayment(0)), 'payments_amount')).toBe(true)
  })
})

describe('syncPaymentRefunds', () => {
  it('derives refunded_paise and the status from the refunds that have not failed', async () => {
    const pay = await newPayment(50000)
    const part = (await reserveRefund({ paymentId: pay.id, amount: 20000, reason: 'part' }, db))!
    expect(await syncPaymentRefunds(pay.id, db)).toMatchObject({ refunded_paise: 20000, status: 'partially_refunded' })

    // A partially refunded payment can still be refunded up to the rest.
    await reserveRefund({ paymentId: pay.id, amount: 30000, reason: 'rest' }, db)
    expect(await syncPaymentRefunds(pay.id, db)).toMatchObject({ refunded_paise: 50000, status: 'refunded' })

    await db.update(refunds).set({ status: 'failed' }).where(eq(refunds.id, part.id))
    expect(await syncPaymentRefunds(pay.id, db)).toMatchObject({ refunded_paise: 30000, status: 'partially_refunded' })
  })

  it('leaves the status of payments that were never captured alone', async () => {
    const pay = await newPayment(50000, 'failed')
    expect(await syncPaymentRefunds(pay.id, db)).toMatchObject({ refunded_paise: 0, status: 'failed' })
    expect(await syncPaymentRefunds('00000000-0000-4000-8000-000000000000', db)).toBeNull()
  })
})

describe('issueDocument', () => {
  const FY = '2026-27'
  const doc = (total: number): IssueDocumentInput['doc'] => ({
    seller: { name: 'KeshDerma Clinic' },
    bill_to: { name: 'Test Patient' },
    line_items: [{ description: 'Consultation', amount_paise: total }],
    subtotal_paise: total,
    total_paise: total,
  })
  const issue = (series: DocumentSeries, ids: { paymentId?: string; refundId?: string }, fy = FY, d = doc(50000)) =>
    issueDocument(
      {
        kind: series === 'INV' ? 'invoice' : 'credit_note',
        series,
        fy,
        prefix: documentPrefix(series, fy),
        paymentId: ids.paymentId ?? null,
        refundId: ids.refundId ?? null,
        doc: d,
      },
      db,
    )
  const counter = async (series: string, fy: string) =>
    (await db.select().from(document_counters)).find((c) => c.series === series && c.fy === fy)?.last_no ?? 0

  it('numbers invoices consecutively per series and financial year', async () => {
    const numbers = []
    for (let i = 0; i < 3; i++) numbers.push((await issue('INV', { paymentId: (await newPayment()).id })).invoice)
    expect(numbers.map((i) => [i.seq, i.number])).toEqual([
      [1, 'KDC/2026-27/0001'],
      [2, 'KDC/2026-27/0002'],
      [3, 'KDC/2026-27/0003'],
    ])
    // Another financial year, and the credit-note series, start again at 1.
    expect((await issue('INV', { paymentId: (await newPayment()).id }, '2027-28')).invoice.number).toBe('KDC/2027-28/0001')
    const pay = await newPayment()
    const refund = (await reserveRefund({ paymentId: pay.id, amount: 50000, reason: 'cancelled' }, db))!
    expect((await issue('CN', { refundId: refund.id, paymentId: pay.id })).invoice).toMatchObject({ kind: 'credit_note', seq: 1, number: 'KDC/CN/2026-27/0001' })
  })

  it('issues one invoice per payment: a replay returns the same invoice and uses no number', async () => {
    const pay = await newPayment()
    const first = await issue('INV', { paymentId: pay.id })
    const replay = await issue('INV', { paymentId: pay.id })
    expect(first.created).toBe(true)
    expect(replay).toEqual({ created: false, invoice: first.invoice })
    expect(await db.select().from(invoices).where(eq(invoices.payment_id, pay.id))).toHaveLength(1)
    // The next payment gets the very next number: the replay left no gap.
    expect((await issue('INV', { paymentId: (await newPayment()).id })).invoice.seq).toBe(first.invoice.seq + 1)
  })

  it('issues one credit note per refund', async () => {
    const pay = await newPayment()
    const refund = (await reserveRefund({ paymentId: pay.id, amount: 10000, reason: 'part' }, db))!
    const first = await issue('CN', { refundId: refund.id, paymentId: pay.id }, FY, doc(10000))
    expect(await issue('CN', { refundId: refund.id, paymentId: pay.id }, FY, doc(10000))).toEqual({ created: false, invoice: first.invoice })
  })

  it('refuses a second invoice for a payment even when written directly (partial unique index)', async () => {
    const pay = await newPayment()
    const { invoice } = await issue('INV', { paymentId: pay.id })
    const copy = { ...invoice, id: undefined, number: 'KDC/2026-27/9999', seq: 9999 }
    const err = await errorOf(() => db.insert(invoices).values(copy))
    expect(isUniqueViolation(err)).toBe(true)
    expect(errorMessage(err)).toContain('invoices_one_per_payment')
  })

  it('consumes no number when the document cannot be written', async () => {
    const before = await counter('INV', FY)
    expect(ruleOf(await errorOf(() => issue('INV', { paymentId: '00000000-0000-4000-8000-000000000000' })))).toBe('payment_not_found')
    expect(ruleOf(await errorOf(() => issue('INV', {})))).toBe('payment_required')
    const noRefund = await newPayment()
    expect(ruleOf(await errorOf(() => issue('CN', { paymentId: noRefund.id })))).toBe('refund_required')
    // The insert itself fails (missing total) after the counter was bumped: the transaction rolls both back.
    const broken = { ...doc(50000), total_paise: null as unknown as number }
    const unwritten = await newPayment()
    await errorOf(() => issue('INV', { paymentId: unwritten.id }, FY, broken))
    expect(await counter('INV', FY)).toBe(before)

    const next = (await issue('INV', { paymentId: (await newPayment()).id })).invoice
    expect(next.seq).toBe(before + 1)
    // Gap-free: the series is exactly 1..n.
    const seqs = (await db.select({ seq: invoices.seq, series: invoices.series, fy: invoices.fy }).from(invoices))
      .filter((i) => i.series === 'INV' && i.fy === FY)
      .map((i) => i.seq)
      .sort((a, b) => a - b)
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1))
  })
})

describe('recordPaymentFailure', () => {
  it('marks a new payment failed and counts the attempt', async () => {
    const pay = await newPayment(50000, 'created')
    expect(await recordPaymentFailure({ id: pay.id, providerPaymentId: 'pay_fail_1', reason: 'Card declined' }, db)).toMatchObject({
      status: 'failed',
      attempts: 1,
      razorpay_payment_id: 'pay_fail_1',
      failure_reason: 'Card declined',
    })
  })

  it('does not count a webhook replay of the same attempt twice; a new attempt counts', async () => {
    const pay = await newPayment(50000, 'created')
    await recordPaymentFailure({ id: pay.id, providerPaymentId: 'pay_replay_1', reason: 'declined' }, db)
    expect((await recordPaymentFailure({ id: pay.id, providerPaymentId: 'pay_replay_1', reason: 'declined' }, db))?.attempts).toBe(1)
    expect(await recordPaymentFailure({ id: pay.id, providerPaymentId: 'pay_replay_2', reason: 'declined again' }, db)).toMatchObject({
      attempts: 2,
      razorpay_payment_id: 'pay_replay_2',
      failure_reason: 'declined again',
    })
  })

  it('never downgrades a captured payment, a refund, or a different authorized attempt', async () => {
    for (const status of ['captured', 'refunded', 'partially_refunded', 'cancelled'] as const) {
      const pay = await newPayment(50000, status, { razorpay_payment_id: `pay_${status}` })
      expect(await recordPaymentFailure({ id: pay.id, providerPaymentId: `pay_${status}`, reason: 'late failure event' }, db), status).toBeNull()
      expect(await getPayment(pay.id)).toMatchObject({ status, attempts: 0, failure_reason: null })
    }

    const authorized = await newPayment(50000, 'authorized', { razorpay_payment_id: 'pay_auth_ok' })
    expect(await recordPaymentFailure({ id: authorized.id, providerPaymentId: 'pay_auth_other', reason: 'other attempt failed' }, db)).toBeNull()
    expect(await getPayment(authorized.id)).toMatchObject({ status: 'authorized', razorpay_payment_id: 'pay_auth_ok' })
    // The same authorized attempt failing (e.g. capture timed out) is recorded.
    expect((await recordPaymentFailure({ id: authorized.id, providerPaymentId: 'pay_auth_ok', reason: 'not captured' }, db))?.status).toBe('failed')

    expect(await recordPaymentFailure({ id: '00000000-0000-4000-8000-000000000000', providerPaymentId: null, reason: 'x' }, db)).toBeNull()
  })

  it('keeps the earlier provider id when the event has none, and caps the stored reason', async () => {
    const pay = await newPayment(50000, 'created')
    await recordPaymentFailure({ id: pay.id, providerPaymentId: 'pay_keep', reason: 'first' }, db)
    const after = await recordPaymentFailure({ id: pay.id, providerPaymentId: null, reason: 'x'.repeat(800) }, db)
    expect(after?.razorpay_payment_id).toBe('pay_keep')
    expect(after?.failure_reason).toHaveLength(500)
  })
})
