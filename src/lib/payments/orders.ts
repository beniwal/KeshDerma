import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, count, desc, eq, inArray, isNotNull, isNull, like, notLike } from 'drizzle-orm'
import { db, payments } from '@/lib/db'
import { isUniqueViolation } from '@/lib/db/errors'
import { getClinicFresh } from '@/lib/settings'
import { audit } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { createOrder } from '@/lib/razorpay/client'
import { publicKeyId, razorpayMode } from '@/lib/razorpay/config'
import { computeGst } from '@/lib/invoices/gst'
import { loadAppointment, PaymentError, type PaymentRow } from './data'
import type { CheckoutInit } from './index'

/** Amount charged online: the fee is GST-exclusive, so add GST at the service's rate (0 = exempt). */
export function orderAmountFor(feePaise: number, gstRate: number, sellerStateCode: string): number {
  return computeGst([{ description: 'fee', sac: '', unitPaise: feePaise, gstRate }], { sellerStateCode }).totalPaise
}

function initFor(row: Pick<PaymentRow, 'id' | 'amount_paise' | 'razorpay_order_id'>): CheckoutInit {
  return {
    orderId: row.razorpay_order_id!,
    amountPaise: row.amount_paise,
    currency: 'INR',
    keyId: publicKeyId(),
    mock: razorpayMode() === 'mock',
    paymentId: row.id,
  }
}

export async function createOrReuseOrder(appointmentId: string): Promise<CheckoutInit> {
  const mode = razorpayMode()
  if (mode === 'disabled') throw new PaymentError('payments_disabled')
  const appt = await loadAppointment({ id: appointmentId })
  if (!appt) throw new PaymentError('not_found')
  if (appt.status !== 'held') throw new PaymentError('not_held')
  if (appt.payment_mode !== 'online') throw new PaymentError('not_online')
  if (appt.fee_paise <= 0) throw new PaymentError('no_fee')
  if (!appt.hold_expires_at || Date.parse(appt.hold_expires_at) <= Date.now()) throw new PaymentError('hold_expired')

  const clinic = await getClinicFresh()
  const amount = orderAmountFor(appt.fee_paise, Number(appt.service?.gst_rate ?? 0), clinic.address.stateCode)

  // Reuse the open order while the hold lasts (Razorpay allows retries on the same order).
  const [existing] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.appointment_id, appt.id),
        eq(payments.provider, 'razorpay'),
        eq(payments.amount_paise, amount),
        inArray(payments.status, ['created', 'failed']),
        isNull(payments.razorpay_payment_link_id),
        isNotNull(payments.razorpay_order_id),
        mode === 'mock' ? like(payments.razorpay_order_id, 'mock_%') : notLike(payments.razorpay_order_id, 'mock_%'),
      ),
    )
    .orderBy(desc(payments.created_at))
    .limit(1)
  if (existing) return initFor(existing)

  const [{ n }] = await db.select({ n: count() }).from(payments).where(eq(payments.appointment_id, appt.id))
  const order = await createOrder(
    { amount, currency: 'INR', receipt: appt.ref, notes: { appointment_id: appt.id, ref: appt.ref } },
    { mockSeed: String(n) },
  )
  const id = randomUUID()
  try {
    await db.insert(payments).values({
      id,
      appointment_id: appt.id,
      patient_id: appt.patient_id,
      purpose: appt.service ? tx(appt.service.name, 'en') : 'Consultation',
      amount_paise: amount,
      currency: 'INR',
      status: 'created',
      provider: 'razorpay',
      razorpay_order_id: order.id,
    })
  } catch (err) {
    // A concurrent request created the same order first (mock ids are deterministic): reuse it.
    if (isUniqueViolation(err)) {
      const [same] = await db.select().from(payments).where(eq(payments.razorpay_order_id, order.id))
      if (same && same.appointment_id === appt.id && same.amount_paise === amount) return initFor(same)
    }
    throw err
  }
  await audit(null, 'payment.order_created', 'payment', id, {
    after: { razorpay_order_id: order.id, amount_paise: amount, ref: appt.ref, mode },
  })
  return initFor({ id, amount_paise: amount, razorpay_order_id: order.id })
}
