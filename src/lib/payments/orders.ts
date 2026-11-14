import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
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

function initFor(row: PaymentRow): CheckoutInit {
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
  const amount = orderAmountFor(appt.fee_paise, Number(appt.services?.gst_rate ?? 0), clinic.address.stateCode)
  const db = serviceDb()

  // Reuse the open order while the hold lasts (Razorpay allows retries on the same order).
  let reuse = db
    .from('payments')
    .select('*')
    .eq('appointment_id', appt.id)
    .eq('provider', 'razorpay')
    .eq('amount_paise', amount)
    .in('status', ['created', 'failed'])
    .is('razorpay_payment_link_id', null)
    .not('razorpay_order_id', 'is', null)
  reuse = mode === 'mock' ? reuse.like('razorpay_order_id', 'mock_%') : reuse.not('razorpay_order_id', 'like', 'mock_%')
  const { data: existing } = await reuse.order('created_at', { ascending: false }).limit(1)
  if (existing?.[0]) return initFor(existing[0])

  const { count } = await db.from('payments').select('id', { count: 'exact', head: true }).eq('appointment_id', appt.id)
  const order = await createOrder(
    { amount, currency: 'INR', receipt: appt.ref, notes: { appointment_id: appt.id, ref: appt.ref } },
    { mockSeed: String(count ?? 0) },
  )
  const { data: row, error } = await db
    .from('payments')
    .insert({
      appointment_id: appt.id,
      patient_id: appt.patient_id,
      purpose: appt.services ? tx(appt.services.name, 'en') : 'Consultation',
      amount_paise: amount,
      currency: 'INR',
      status: 'created',
      provider: 'razorpay',
      razorpay_order_id: order.id,
    })
    .select('*')
    .single()
  if (error) {
    // A concurrent request created the same order first (mock ids are deterministic): reuse it.
    if (error.code === '23505') {
      const { data: same } = await db.from('payments').select('*').eq('razorpay_order_id', order.id).maybeSingle()
      if (same && same.appointment_id === appt.id && same.amount_paise === amount) return initFor(same)
    }
    throw new Error(`payments insert: ${error.message}`)
  }
  await audit(null, 'payment.order_created', 'payment', row.id, {
    after: { razorpay_order_id: order.id, amount_paise: amount, ref: appt.ref, mode },
  })
  return initFor(row)
}
