import 'server-only'
import { eq } from 'drizzle-orm'
import { db, appointments, payments } from '@/lib/db'
import { mockId } from '@/lib/razorpay/client'
import { isMockId, isMockMode } from '@/lib/razorpay/config'
import type { RazorpayPayment, RazorpayPaymentLink, RazorpayRefund, RazorpayWebhookEvent } from '@/lib/razorpay/types'
import { PaymentError } from './data'
import { ingestEvent } from './events'

/**
 * Development payment simulator (mock mode only: no Razorpay keys and NODE_ENV !== 'production').
 * Builds the same events Razorpay would send and feeds them to ingestEvent, the function the
 * webhook route calls after verifying the signature, so the full processing path is exercised.
 */
function assertMock() {
  if (!isMockMode()) throw new PaymentError('invalid', 'The payment simulator is only available in development without Razorpay keys.')
}

const now = () => Math.floor(Date.now() / 1000)

function event(name: string, payload: RazorpayWebhookEvent['payload']): RazorpayWebhookEvent {
  return { entity: 'event', account_id: 'acc_mock', event: name, contains: Object.keys(payload), payload, created_at: now() }
}

function paymentEntity(
  id: string,
  orderId: string | null,
  amount: number,
  outcome: 'success' | 'failure',
  extra: Partial<RazorpayPayment> = {},
): RazorpayPayment {
  return {
    id,
    entity: 'payment',
    amount,
    currency: 'INR',
    status: outcome === 'success' ? 'captured' : 'failed',
    order_id: orderId,
    method: 'upi',
    captured: outcome === 'success',
    vpa: outcome === 'success' ? 'success@razorpay' : 'failure@razorpay',
    error_code: outcome === 'failure' ? 'BAD_REQUEST_ERROR' : null,
    error_description: outcome === 'failure' ? 'Payment declined by the bank (simulated)' : null,
    error_reason: outcome === 'failure' ? 'payment_failed' : null,
    error_source: outcome === 'failure' ? 'bank' : null,
    error_step: outcome === 'failure' ? 'payment_authorization' : null,
    created_at: now(),
    ...extra,
  }
}

/** Simulate a checkout payment attempt on a mock order. */
export async function simulateOrderPayment(orderId: string, outcome: 'success' | 'failure') {
  assertMock()
  if (!isMockId(orderId)) throw new PaymentError('invalid')
  const [row] = await db.select().from(payments).where(eq(payments.razorpay_order_id, orderId))
  if (!row) throw new PaymentError('not_found')
  const attempt = row.attempts + 1
  const payId = mockId('mock_pay_', `${orderId}|${attempt}|${outcome}`)
  const entity = paymentEntity(payId, orderId, row.amount_paise, outcome)
  if (outcome === 'success') {
    await ingestEvent(mockId('mock_evt_', `payment.captured|${payId}`), event('payment.captured', { payment: { entity } }))
    await ingestEvent(
      mockId('mock_evt_', `order.paid|${payId}`),
      event('order.paid', {
        payment: { entity },
        order: {
          entity: {
            id: orderId,
            entity: 'order',
            amount: row.amount_paise,
            amount_paid: row.amount_paise,
            amount_due: 0,
            currency: 'INR',
            receipt: null,
            status: 'paid',
            attempts: attempt,
            notes: {},
            created_at: now(),
          },
        },
      }),
    )
  } else {
    await ingestEvent(mockId('mock_evt_', `payment.failed|${payId}`), event('payment.failed', { payment: { entity } }))
  }
  const [after] = await db
    .select({ status: payments.status, failure_reason: payments.failure_reason, appointment_id: payments.appointment_id })
    .from(payments)
    .where(eq(payments.id, row.id))
  return { paymentId: payId, status: after?.status ?? row.status, failureReason: after?.failure_reason ?? null }
}

/** Simulate the patient paying a mock payment link (admin, development only). */
export async function simulatePaymentLinkPaid(paymentRowId: string) {
  assertMock()
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentRowId))
  if (!row?.razorpay_payment_link_id || !isMockId(row.razorpay_payment_link_id)) throw new PaymentError('invalid')
  const appt = row.appointment_id
    ? (await db.select({ ref: appointments.ref }).from(appointments).where(eq(appointments.id, row.appointment_id)))[0]
    : null
  const payId = mockId('mock_pay_', `${row.razorpay_payment_link_id}|paid`)
  const link: RazorpayPaymentLink = {
    id: row.razorpay_payment_link_id,
    entity: 'payment_link',
    amount: row.amount_paise,
    amount_paid: row.amount_paise,
    currency: 'INR',
    description: row.purpose,
    reference_id: row.id,
    short_url: row.payment_link_url ?? '',
    status: 'paid',
    expire_by: null,
    notes: { kd_payment_id: row.id, ...(appt?.ref ? { appointment_ref: appt.ref } : {}) },
    created_at: now(),
  }
  const entity = paymentEntity(payId, mockId('mock_order_', `${row.razorpay_payment_link_id}|order`), row.amount_paise, 'success')
  await ingestEvent(mockId('mock_evt_', `payment_link.paid|${payId}`), event('payment_link.paid', { payment_link: { entity: link }, payment: { entity } }))
  return payId
}

/** Mock refunds are processed immediately, through the refund.processed webhook path. */
export async function simulateRefundProcessed(refund: RazorpayRefund) {
  assertMock()
  await ingestEvent(mockId('mock_evt_', `refund.processed|${refund.id}`), event('refund.processed', { refund: { entity: refund } }))
}
