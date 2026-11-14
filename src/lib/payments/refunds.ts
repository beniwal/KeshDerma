import 'server-only'
import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm'
import { db, payments, refunds } from '@/lib/db'
import { DbError } from '@/lib/db/errors'
import { reserveRefund, syncPaymentRefunds } from '@/lib/db/procedures'
import { iso } from '@/lib/db/time'
import { audit } from '@/lib/audit'
import { formatINR } from '@/lib/format'
import { createRefund, RazorpayError } from '@/lib/razorpay/client'
import { isMockId, isMockMode } from '@/lib/razorpay/config'
import { notesOf, type RazorpayRefund } from '@/lib/razorpay/types'
import { createCreditNoteForRefund } from '@/lib/invoices'
import { isUuid, PaymentError, type Actor, type PaymentRow, type RefundRow } from './data'
import { refundTargetPaise } from './math'
import { alertStaff, sendRefundNotice } from './notifications'

const TERMINAL = new Set(['processed', 'failed'])

function mapRefundStatus(s: string): 'pending' | 'processed' | 'failed' {
  return s === 'processed' ? 'processed' : s === 'failed' ? 'failed' : 'pending'
}

/** After a refund is processed: stamp it, issue the credit note, email the patient. Idempotent. */
export async function onRefundProcessed(refundId: string): Promise<void> {
  db.update(refunds)
    .set({ processed_at: iso() })
    .where(and(eq(refunds.id, refundId), isNull(refunds.processed_at)))
    .run()
  await createCreditNoteForRefund(refundId)
  await sendRefundNotice(refundId)
}

/**
 * Apply a Razorpay refund entity (from the refunds API or a refund.* webhook) to our refunds row.
 * Finds the row by Razorpay id, then by our own id in notes.kd_refund_id; refunds created in the
 * Razorpay dashboard get a new row. Terminal states (processed/failed) are never overwritten.
 */
export async function applyRefundEntity(r: RazorpayRefund): Promise<RefundRow | null> {
  let row: RefundRow | null = db.select().from(refunds).where(eq(refunds.razorpay_refund_id, r.id)).get() ?? null
  if (!row) {
    const kd = notesOf(r.notes).kd_refund_id
    if (isUuid(kd)) {
      const byId = db.select().from(refunds).where(eq(refunds.id, kd)).get()
      if (byId && (!byId.razorpay_refund_id || byId.razorpay_refund_id === r.id)) row = byId
    }
  }
  if (!row) {
    const payment = db.select({ id: payments.id }).from(payments).where(eq(payments.razorpay_payment_id, r.payment_id)).get()
    if (!payment) return null
    const inserted = db
      .insert(refunds)
      .values({
        payment_id: payment.id,
        amount_paise: r.amount,
        razorpay_refund_id: r.id,
        status: mapRefundStatus(r.status),
        reason: notesOf(r.notes).reason ?? 'Refund issued from the Razorpay dashboard',
      })
      .onConflictDoNothing({ target: refunds.razorpay_refund_id })
      .returning()
      .get()
    if (inserted) await audit(null, 'refund.external', 'refund', inserted.id, { after: { razorpay_refund_id: r.id, amount_paise: r.amount } })
    // Nothing inserted: a concurrent delivery inserted it first.
    row = inserted ?? db.select().from(refunds).where(eq(refunds.razorpay_refund_id, r.id)).get()!
  }

  const next = mapRefundStatus(r.status)
  if (!TERMINAL.has(row.status)) {
    const updated = db
      .update(refunds)
      .set({
        razorpay_refund_id: r.id,
        status: next,
        processed_at: next === 'processed' ? iso() : null,
      })
      .where(and(eq(refunds.id, row.id), notInArray(refunds.status, ['processed', 'failed'])))
      .returning()
      .get()
    if (updated) {
      row = updated
      if (next !== 'pending') {
        await audit(null, `refund.${next}`, 'refund', row.id, { after: { razorpay_refund_id: r.id, amount_paise: row.amount_paise } })
      }
    }
  } else if (!row.razorpay_refund_id) {
    db.update(refunds).set({ razorpay_refund_id: r.id }).where(eq(refunds.id, row.id)).run()
  }

  syncPaymentRefunds(row.payment_id)
  if (row.status === 'processed') await onRefundProcessed(row.id)
  if (row.status === 'failed' && next === 'failed') {
    await alertStaff(`Refund ${r.id} of ${formatINR(row.amount_paise)} failed at Razorpay. Please review it in Payments.`)
  }
  return row
}

/** Reserve the amount in the database (see reserveRefund), mapping its refusals to PaymentError. */
function reserve(p: Parameters<typeof reserveRefund>[0]): RefundRow | null {
  try {
    return reserveRefund(p)
  } catch (err) {
    if (err instanceof DbError && err.message === 'refund_exceeds_payment') throw new PaymentError('refund_exceeds_payment')
    if (err instanceof DbError && err.message === 'payment_not_refundable') throw new PaymentError('not_refundable')
    throw err
  }
}

/**
 * Refund a payment, either an explicit amount or up to a target total refunded.
 * The amount is reserved in the database first (no double refunds under concurrency), then sent
 * to Razorpay. Cash/desk payments are recorded as refunded at the desk. Mock payments run a
 * synthetic refund.processed event through the webhook processing path.
 * Returns the refund row, or null when there was nothing left to refund.
 */
export async function refundPayment(
  payment: PaymentRow,
  req: { amountPaise?: number; targetPaise?: number },
  reason: string,
  actor: Actor | null,
): Promise<RefundRow | null> {
  const reserved = reserve({
    paymentId: payment.id,
    amount: req.amountPaise ?? null,
    targetTotal: req.targetPaise ?? null,
    reason,
    createdBy: actor?.id ?? null,
  })
  if (!reserved) return null
  syncPaymentRefunds(payment.id)
  await audit(actor, 'refund.create', 'refund', reserved.id, {
    after: { payment_id: payment.id, amount_paise: reserved.amount_paise, reason, provider: payment.provider },
  })

  const reload = () => db.select().from(refunds).where(eq(refunds.id, reserved.id)).get() ?? null

  const fail = async (message: string) => {
    db.update(refunds).set({ status: 'failed' }).where(eq(refunds.id, reserved.id)).run()
    syncPaymentRefunds(payment.id)
    await audit(actor, 'refund.failed', 'refund', reserved.id, { after: { error: message } })
  }

  if (payment.provider !== 'razorpay') {
    // Cash or manual payments are refunded in person at the desk.
    db.update(refunds).set({ status: 'processed', processed_at: iso() }).where(eq(refunds.id, reserved.id)).run()
    syncPaymentRefunds(payment.id)
    await onRefundProcessed(reserved.id)
    return reload()
  }

  if (!payment.razorpay_payment_id) {
    await fail('No Razorpay payment id on this payment')
    throw new PaymentError('no_provider_payment')
  }

  if (isMockId(payment.razorpay_payment_id)) {
    if (!isMockMode()) {
      await fail('Mock payment cannot be refunded with live Razorpay keys')
      throw new PaymentError('provider_error', 'This is a development (mock) payment.')
    }
    const entity = await createRefund(payment.razorpay_payment_id, {
      amount: reserved.amount_paise,
      notes: { kd_refund_id: reserved.id, reason: reason.slice(0, 250) },
      speed: 'normal',
    })
    const { simulateRefundProcessed } = await import('./mock')
    await simulateRefundProcessed(entity)
    return reload()
  }

  let entity: RazorpayRefund
  try {
    entity = await createRefund(payment.razorpay_payment_id, {
      amount: reserved.amount_paise,
      notes: { kd_refund_id: reserved.id, reason: reason.slice(0, 250) },
      speed: 'normal',
    })
  } catch (err) {
    if (err instanceof RazorpayError) {
      await fail(`${err.code ?? 'ERROR'}: ${err.message}`)
      throw new PaymentError('provider_error', err.message)
    }
    // Unknown outcome (e.g. timeout): keep it pending; the refund.* webhook reconciles via notes.
    throw err
  }
  return applyRefundEntity(entity)
}

/** Contract implementation: see refundForCancellation in ./index.ts. */
export async function refundAppointmentPayments(
  appointmentId: string,
  percent: number,
  reason: string,
  actor: Actor | null,
): Promise<{ refundedPaise: number }> {
  if (!(percent > 0)) return { refundedPaise: 0 }
  const rows = db
    .select()
    .from(payments)
    .where(and(eq(payments.appointment_id, appointmentId), eq(payments.provider, 'razorpay'), inArray(payments.status, ['captured', 'partially_refunded'])))
    .all()
  let total = 0
  for (const row of rows) {
    const target = refundTargetPaise(row.amount_paise, percent)
    if (target <= 0) continue
    try {
      const r = await refundPayment(row, { targetPaise: target }, reason, actor)
      if (r && r.status !== 'failed') total += r.amount_paise
    } catch (err) {
      console.error('[payments] cancellation refund failed', row.id, err instanceof Error ? err.message : err)
      await alertStaff(`Automatic refund failed for payment ${row.razorpay_payment_id ?? row.id}. Please refund it manually in Payments.`)
    }
  }
  return { refundedPaise: total }
}
