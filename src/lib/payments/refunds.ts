import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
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

async function syncRefunds(paymentId: string) {
  const { error } = await serviceDb().rpc('sync_payment_refunds', { p_payment_id: paymentId })
  if (error) throw new Error(`sync_payment_refunds: ${error.message}`)
}

/** After a refund is processed: stamp it, issue the credit note, email the patient. Idempotent. */
export async function onRefundProcessed(refundId: string): Promise<void> {
  const db = serviceDb()
  await db.from('refunds').update({ processed_at: new Date().toISOString() }).eq('id', refundId).is('processed_at', null)
  await createCreditNoteForRefund(refundId)
  await sendRefundNotice(refundId)
}

/**
 * Apply a Razorpay refund entity (from the refunds API or a refund.* webhook) to our refunds row.
 * Finds the row by Razorpay id, then by our own id in notes.kd_refund_id; refunds created in the
 * Razorpay dashboard get a new row. Terminal states (processed/failed) are never overwritten.
 */
export async function applyRefundEntity(r: RazorpayRefund): Promise<RefundRow | null> {
  const db = serviceDb()
  let { data: row } = await db.from('refunds').select('*').eq('razorpay_refund_id', r.id).maybeSingle()
  if (!row) {
    const kd = notesOf(r.notes).kd_refund_id
    if (isUuid(kd)) {
      const res = await db.from('refunds').select('*').eq('id', kd).maybeSingle()
      if (res.data && (!res.data.razorpay_refund_id || res.data.razorpay_refund_id === r.id)) row = res.data
    }
  }
  if (!row) {
    const { data: payment } = await db.from('payments').select('id').eq('razorpay_payment_id', r.payment_id).maybeSingle()
    if (!payment) return null
    const ins = await db
      .from('refunds')
      .insert({
        payment_id: payment.id,
        amount_paise: r.amount,
        razorpay_refund_id: r.id,
        status: mapRefundStatus(r.status),
        reason: notesOf(r.notes).reason ?? 'Refund issued from the Razorpay dashboard',
      })
      .select('*')
      .single()
    if (ins.error) {
      // A concurrent delivery inserted it first.
      const again = await db.from('refunds').select('*').eq('razorpay_refund_id', r.id).maybeSingle()
      if (!again.data) throw new Error(`refunds insert: ${ins.error.message}`)
      row = again.data
    } else {
      row = ins.data
      await audit(null, 'refund.external', 'refund', row.id, { after: { razorpay_refund_id: r.id, amount_paise: r.amount } })
    }
  }

  const next = mapRefundStatus(r.status)
  if (!TERMINAL.has(row.status)) {
    const { data: updated } = await db
      .from('refunds')
      .update({
        razorpay_refund_id: r.id,
        status: next,
        processed_at: next === 'processed' ? new Date().toISOString() : null,
      })
      .eq('id', row.id)
      .not('status', 'in', '(processed,failed)')
      .select('*')
      .maybeSingle()
    if (updated) {
      row = updated
      if (next !== 'pending') {
        await audit(null, `refund.${next}`, 'refund', row.id, { after: { razorpay_refund_id: r.id, amount_paise: row.amount_paise } })
      }
    }
  } else if (!row.razorpay_refund_id) {
    await db.from('refunds').update({ razorpay_refund_id: r.id }).eq('id', row.id)
  }

  await syncRefunds(row.payment_id)
  if (row.status === 'processed') await onRefundProcessed(row.id)
  if (row.status === 'failed' && next === 'failed') {
    await alertStaff(`Refund ${r.id} of ${formatINR(row.amount_paise)} failed at Razorpay. Please review it in Payments.`)
  }
  return row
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
  const db = serviceDb()
  const { data, error } = await db.rpc('reserve_refund', {
    p_payment_id: payment.id,
    p_amount: (req.amountPaise ?? null) as number,
    p_target_total: (req.targetPaise ?? null) as number,
    p_reason: reason,
    p_created_by: (actor?.id ?? null) as string,
  })
  if (error) {
    if (error.message.includes('refund_exceeds_payment')) throw new PaymentError('refund_exceeds_payment')
    if (error.message.includes('payment_not_refundable')) throw new PaymentError('not_refundable')
    throw new Error(`reserve_refund: ${error.message}`)
  }
  const reserved = (data ?? [])[0]
  if (!reserved) return null
  await syncRefunds(payment.id)
  await audit(actor, 'refund.create', 'refund', reserved.id, {
    after: { payment_id: payment.id, amount_paise: reserved.amount_paise, reason, provider: payment.provider },
  })

  const fail = async (message: string) => {
    await db.from('refunds').update({ status: 'failed' }).eq('id', reserved.id)
    await syncRefunds(payment.id)
    await audit(actor, 'refund.failed', 'refund', reserved.id, { after: { error: message } })
  }

  if (payment.provider !== 'razorpay') {
    // Cash or manual payments are refunded in person at the desk.
    await db.from('refunds').update({ status: 'processed', processed_at: new Date().toISOString() }).eq('id', reserved.id)
    await syncRefunds(payment.id)
    await onRefundProcessed(reserved.id)
    return (await db.from('refunds').select('*').eq('id', reserved.id).single()).data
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
    return (await db.from('refunds').select('*').eq('id', reserved.id).single()).data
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
  const { data: rows, error } = await serviceDb()
    .from('payments')
    .select('*')
    .eq('appointment_id', appointmentId)
    .eq('provider', 'razorpay')
    .in('status', ['captured', 'partially_refunded'])
  if (error) throw new Error(`payments: ${error.message}`)
  let total = 0
  for (const row of rows ?? []) {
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
