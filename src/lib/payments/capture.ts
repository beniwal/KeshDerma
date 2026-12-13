import 'server-only'
import { after } from 'next/server'
import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { db, appointments, invoices, payments } from '@/lib/db'
import { runAfter } from '@/lib/after'
import { pushToStaff } from '@/lib/notify/staff-push'
import { recordPaymentFailure } from '@/lib/db/procedures'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { audit } from '@/lib/audit'
import { formatINR } from '@/lib/format'
import { confirmAppointmentAfterPayment } from '@/lib/booking/lifecycle'
import { createInvoiceForPayment } from '@/lib/invoices'
import { notesOf, type RazorpayPayment } from '@/lib/razorpay/types'
import { isUuid, type PaymentRow } from './data'
import { alertStaff, notifySlotConflict, sendPaymentReceipt } from './notifications'
import { refundPayment } from './refunds'

export type CaptureSource = 'webhook' | 'checkout' | 'callback' | 'mock' | 'link' | 'desk'

export type CaptureOutcome =
  | 'confirmed'
  | 'already'
  | 'conflict'
  | 'not_found'
  | 'confirm_failed'
  | 'no_appointment'
  | 'duplicate'
  | 'amount_mismatch'

export type CaptureResult = { outcome: CaptureOutcome; warnings: string[] }

/** Statuses a payment row may move to captured from (a cancelled link can still be paid in a race). */
const CAPTURABLE = ['created', 'authorized', 'failed', 'cancelled'] as const

/** Our payments row for a Razorpay payment: by payment id, then order id, then notes.kd_payment_id. */
export async function findPaymentRow(p: Pick<RazorpayPayment, 'id' | 'order_id' | 'notes'>): Promise<PaymentRow | null> {
  const [byPay] = await db.select().from(payments).where(eq(payments.razorpay_payment_id, p.id))
  if (byPay) return byPay
  if (p.order_id) {
    const [byOrder] = await db.select().from(payments).where(eq(payments.razorpay_order_id, p.order_id))
    if (byOrder) return byOrder
  }
  const kd = notesOf(p.notes).kd_payment_id
  if (isUuid(kd)) {
    const [byId] = await db.select().from(payments).where(eq(payments.id, kd))
    if (byId) return byId
  }
  return null
}

type ConfirmResult = Awaited<ReturnType<typeof confirmAppointmentAfterPayment>> | 'error'

/** Booking's confirm, wrapped: a failure there must never lose a captured payment. */
async function safeConfirm(appointmentId: string): Promise<{ result: ConfirmResult; error?: string }> {
  try {
    return { result: await confirmAppointmentAfterPayment(appointmentId) }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[payments] confirmAppointmentAfterPayment failed', appointmentId, message)
    return { result: 'error', error: message }
  }
}

/** Invoice, then receipt. Both idempotent; safe to run from webhook retries. */
export async function finalizeCapturedPayment(paymentId: string): Promise<void> {
  await createInvoiceForPayment(paymentId)
  await sendPaymentReceipt(paymentId)
}

function schedule(paymentId: string, defer: boolean): Promise<void> | void {
  if (!defer) return finalizeCapturedPayment(paymentId)
  // Early (checkout) confirmations answer the patient first; the webhook repeats this if it fails.
  after(() =>
    finalizeCapturedPayment(paymentId).catch((err) =>
      console.error('[payments] deferred invoice/receipt failed', paymentId, err instanceof Error ? err.message : err),
    ),
  )
}

/** Is another captured online order for the same appointment the "first" one? (deterministic tie-break) */
async function isDuplicateOrderPayment(current: PaymentRow): Promise<boolean> {
  if (!current.appointment_id || current.razorpay_payment_link_id || current.provider !== 'razorpay') return false
  const [inv] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.payment_id, current.id), eq(invoices.kind, 'invoice')))
    .limit(1)
  if (inv) return false
  const others = await db
    .select({ id: payments.id, paid_at: payments.paid_at })
    .from(payments)
    .where(
      and(
        eq(payments.appointment_id, current.appointment_id),
        eq(payments.provider, 'razorpay'),
        isNull(payments.razorpay_payment_link_id),
        ne(payments.id, current.id),
        inArray(payments.status, ['captured', 'partially_refunded']),
      ),
    )
  const mine = current.paid_at ?? ''
  return others.some((o) => (o.paid_at ?? '') < mine || ((o.paid_at ?? '') === mine && o.id < current.id))
}

/**
 * The single capture path for webhooks, checkout verification, the hosted callback, payment links
 * and the development simulator. Idempotent: replays only repeat steps that did not finish.
 * 1. mark captured  2. confirm the appointment (conflict → full refund)  3. invoice + receipt.
 */
export async function applyCapturedPayment(
  row: PaymentRow,
  p: RazorpayPayment,
  opts: { source: CaptureSource; defer?: boolean },
): Promise<CaptureResult> {
  const warnings: string[] = []

  if (p.currency !== 'INR' || p.amount !== row.amount_paise) {
    await db
      .update(payments)
      .set({
        status: 'captured',
        razorpay_payment_id: p.id,
        method: p.method,
        paid_at: row.paid_at ?? iso(),
        failure_reason: `Amount mismatch: expected ${row.amount_paise}, received ${p.amount} ${p.currency}`,
      })
      .where(and(eq(payments.id, row.id), inArray(payments.status, [...CAPTURABLE])))
    await audit(null, 'payment.amount_mismatch', 'payment', row.id, { after: { expected: row.amount_paise, received: p.amount, currency: p.currency } })
    await alertStaff(`Payment ${p.id} amount ${p.amount} ${p.currency} does not match the expected ${formatINR(row.amount_paise)}. Not confirmed; please review.`)
    return { outcome: 'amount_mismatch', warnings: ['amount_mismatch'] }
  }

  // Compare-and-set: only the call that moves the row to captured audits and alerts.
  const updated =
    affectedRows(
      await db
        .update(payments)
        .set({
          status: 'captured',
          razorpay_payment_id: p.id,
          razorpay_order_id: row.razorpay_order_id ?? p.order_id ?? null,
          method: p.method ?? row.method,
          paid_at: row.paid_at ?? iso(),
          failure_reason: null,
        })
        .where(and(eq(payments.id, row.id), inArray(payments.status, [...CAPTURABLE]))),
    ) > 0
  const [fresh] = await db.select().from(payments).where(eq(payments.id, row.id))
  const current = fresh ?? row
  if (updated) {
    await audit(null, 'payment.captured', 'payment', row.id, {
      before: { status: row.status },
      after: { status: 'captured', razorpay_payment_id: p.id, method: p.method, source: opts.source },
    })
    // Paid bookings already alert staff as "New booking (paid)"; links and other payments don't.
    if (current.razorpay_payment_link_id || !current.appointment_id) {
      runAfter('payment-received-push', () =>
        pushToStaff({ kind: 'payment', body: `${formatINR(current.amount_paise)} · ${current.purpose}`, paymentId: current.id, appointmentId: current.appointment_id }),
      )
    }
  }

  if (!current.appointment_id) {
    await schedule(current.id, Boolean(opts.defer))
    return { outcome: 'no_appointment', warnings }
  }

  if (await isDuplicateOrderPayment(current)) {
    const refund = await refundPayment(current, { targetPaise: current.amount_paise }, 'Duplicate payment for the same booking', null)
    await alertStaff(`Duplicate payment ${p.id} for one booking; refunded ${formatINR(refund?.amount_paise ?? 0)} automatically.`)
    return { outcome: 'duplicate', warnings: ['duplicate_payment_refunded'] }
  }

  const [appt] = await db
    .select({ id: appointments.id, ref: appointments.ref, status: appointments.status })
    .from(appointments)
    .where(eq(appointments.id, current.appointment_id))
  // Payment links can be for extras on an existing visit; only a pending booking needs confirming.
  const needsConfirm = !current.razorpay_payment_link_id || (appt && (appt.status === 'held' || appt.status === 'expired'))
  let outcome: CaptureOutcome = 'already'
  if (needsConfirm) {
    const { result, error } = await safeConfirm(current.appointment_id)
    if (result === 'conflict') {
      const refund = await refundPayment(
        current,
        { targetPaise: current.amount_paise },
        'Slot no longer available after the hold ended',
        null,
      )
      if (refund && refund.status !== 'failed') await notifySlotConflict(current.id, refund.amount_paise)
      await audit(null, 'payment.slot_conflict', 'payment', current.id, { after: { refunded_paise: refund?.amount_paise ?? 0 } })
      return { outcome: 'conflict', warnings: ['slot_conflict_refunded'] }
    }
    if (result === 'error') {
      outcome = 'confirm_failed'
      warnings.push(`confirm_failed: ${error}`)
      await alertStaff(`Payment received for booking ${appt?.ref ?? current.appointment_id}, but automatic confirmation failed. Please confirm it manually.`)
    } else if (result === 'not_found') {
      outcome = 'not_found'
      warnings.push('appointment_not_found')
      await alertStaff(`Payment ${p.id} received for a booking that could not be found. Please review.`)
    } else {
      outcome = result
    }
  }

  await schedule(current.id, Boolean(opts.defer))
  return { outcome, warnings }
}

/**
 * Checkout said success but Razorpay reports the payment as authorized (not yet captured), or could
 * not be reached. The signature proves the payment succeeded, so secure the slot now; the
 * payment.captured webhook finishes capture, invoice and receipt.
 */
export async function applyAuthorizedPayment(row: PaymentRow, p: Pick<RazorpayPayment, 'id' | 'method'>): Promise<CaptureResult> {
  const updated = affectedRows(
    await db
      .update(payments)
      .set({ status: 'authorized', razorpay_payment_id: p.id, method: p.method ?? row.method, failure_reason: null })
      .where(and(eq(payments.id, row.id), inArray(payments.status, ['created', 'failed']))),
  )
  if (updated) {
    await audit(null, 'payment.authorized', 'payment', row.id, { before: { status: row.status }, after: { status: 'authorized', razorpay_payment_id: p.id } })
  }
  if (!row.appointment_id) return { outcome: 'no_appointment', warnings: [] }
  const { result, error } = await safeConfirm(row.appointment_id)
  if (result === 'error') return { outcome: 'confirm_failed', warnings: [`confirm_failed: ${error}`] }
  // A conflict cannot be refunded until capture; the payment.captured webhook handles it.
  return { outcome: result === 'conflict' ? 'conflict' : result, warnings: [] }
}

/** payment.failed: record the attempt and keep the hold so the patient can retry. */
export async function applyFailedPayment(p: RazorpayPayment): Promise<PaymentRow | null> {
  const row = await findPaymentRow(p)
  if (!row) return null
  const reason = p.error_description || p.error_reason || 'Payment failed'
  const updated = await recordPaymentFailure({ id: row.id, providerPaymentId: p.id, reason })
  if (updated && (row.status !== 'failed' || row.razorpay_payment_id !== p.id)) {
    await audit(null, 'payment.failed', 'payment', row.id, { after: { razorpay_payment_id: p.id, reason, attempts: updated.attempts } })
  }
  return updated
}
