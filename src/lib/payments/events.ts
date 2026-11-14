import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import type { Json } from '@/lib/supabase/database.types'
import { notesOf, type RazorpayPayment, type RazorpayPaymentLink, type RazorpayWebhookEvent } from '@/lib/razorpay/types'
import { applyCapturedPayment, applyFailedPayment, findPaymentRow } from './capture'
import { isUuid, type PaymentRow } from './data'
import { processOnce, type EventStore } from './idempotency'
import { applyRefundEntity } from './refunds'

/**
 * Webhook event processing. Every event is stored in payment_events keyed by Razorpay's event id
 * (x-razorpay-event-id). A processed event is a no-op on redelivery; an event whose processing
 * failed is processed again (all handlers are idempotent), and the error is kept on the row.
 */
export async function ingestEvent(eventId: string, event: RazorpayWebhookEvent): Promise<'processed' | 'duplicate'> {
  return processOnce(supabaseEventStore, eventId, event, dispatchEvent)
}

const supabaseEventStore: EventStore<RazorpayWebhookEvent> = {
  async insertIfAbsent(id, event) {
    const { data, error } = await serviceDb()
      .from('payment_events')
      .upsert({ id, event: event.event, payload: event as unknown as NonNullable<Json> }, { onConflict: 'id', ignoreDuplicates: true })
      .select('id')
    if (error) throw new Error(`payment_events insert: ${error.message}`)
    return (data?.length ?? 0) > 0
  },
  async processedAt(id) {
    const { data } = await serviceDb().from('payment_events').select('processed_at').eq('id', id).maybeSingle()
    return data?.processed_at ?? null
  },
  async markProcessed(id, warnings) {
    await serviceDb()
      .from('payment_events')
      .update({ processed_at: new Date().toISOString(), error: warnings.length ? `warnings: ${warnings.join('; ')}`.slice(0, 2000) : null })
      .eq('id', id)
  },
  async markFailed(id, message) {
    await serviceDb().from('payment_events').update({ error: message.slice(0, 2000) }).eq('id', id)
  },
}

/** Route one event to its handler. Returns non-fatal warnings to record on the event row. */
export async function dispatchEvent(event: RazorpayWebhookEvent): Promise<string[]> {
  const payment = event.payload.payment?.entity
  switch (event.event) {
    case 'payment.captured':
    case 'order.paid': {
      if (!payment) return ['no payment entity']
      if (payment.status !== 'captured' && event.event === 'payment.captured') return [`payment status ${payment.status}`]
      const row = await findPaymentRow(payment)
      if (!row) return [`no payments row for ${payment.id} / ${payment.order_id ?? '-'}`]
      const res = await applyCapturedPayment(row, payment, { source: 'webhook' })
      return res.warnings
    }
    case 'payment.authorized':
      // Orders auto-capture; the matching payment.captured event does the work.
      return []
    case 'payment.failed': {
      if (!payment) return ['no payment entity']
      const row = await applyFailedPayment(payment)
      return row ? [] : [`no payments row for ${payment.id}`]
    }
    case 'refund.created':
    case 'refund.processed':
    case 'refund.failed': {
      const refund = event.payload.refund?.entity
      if (!refund) return ['no refund entity']
      const row = await applyRefundEntity(refund)
      return row ? [] : [`no payment for refund ${refund.id}`]
    }
    case 'payment_link.paid': {
      const link = event.payload.payment_link?.entity
      if (!link || !payment) return ['no payment_link or payment entity']
      return applyPaymentLinkPaid(link, payment)
    }
    case 'payment_link.cancelled':
    case 'payment_link.expired': {
      const link = event.payload.payment_link?.entity
      if (!link) return ['no payment_link entity']
      const { data } = await serviceDb()
        .from('payments')
        .update({ status: 'cancelled', failure_reason: event.event === 'payment_link.expired' ? 'Link expired' : 'Link cancelled' })
        .eq('razorpay_payment_link_id', link.id)
        .eq('status', 'created')
        .select('id')
      for (const r of data ?? []) await audit(null, event.event, 'payment', r.id, {})
      return []
    }
    default:
      return [`ignored event ${event.event}`]
  }
}

/**
 * payment_link.paid: find (or create) the payments row for the link, attach it to the booking named
 * in notes.appointment_ref, then run the common capture path (invoice + receipt).
 */
export async function applyPaymentLinkPaid(link: RazorpayPaymentLink, payment: RazorpayPayment): Promise<string[]> {
  const db = serviceDb()
  const notes = notesOf(link.notes)
  let row: PaymentRow | null = (await db.from('payments').select('*').eq('razorpay_payment_link_id', link.id).maybeSingle()).data
  if (!row && isUuid(link.reference_id)) {
    row = (await db.from('payments').select('*').eq('id', link.reference_id).maybeSingle()).data
  }
  if (!row) row = await findPaymentRow(payment)
  if (!row) {
    // A link created in the Razorpay dashboard: record it so the money is accounted for.
    const phone = link.customer?.contact ?? null
    const patient = phone ? (await db.from('patients').select('id').eq('phone', phone).maybeSingle()).data : null
    const ins = await db
      .from('payments')
      .insert({
        purpose: link.description || 'Payment link',
        amount_paise: link.amount,
        status: 'created',
        provider: 'razorpay',
        razorpay_payment_link_id: link.id,
        payment_link_url: link.short_url,
        patient_id: patient?.id ?? null,
      })
      .select('*')
      .single()
    if (ins.error) throw new Error(`payments insert: ${ins.error.message}`)
    row = ins.data
  }

  const ref = notes.appointment_ref?.toUpperCase()
  if (ref && !row.appointment_id) {
    const { data: appt } = await db.from('appointments').select('id, patient_id').eq('ref', ref).maybeSingle()
    if (appt) {
      const { data: attached } = await db
        .from('payments')
        .update({ appointment_id: appt.id, patient_id: row.patient_id ?? appt.patient_id })
        .eq('id', row.id)
        .select('*')
        .single()
      if (attached) row = attached
    }
  }
  if (!row.razorpay_payment_link_id) {
    await db.from('payments').update({ razorpay_payment_link_id: link.id, payment_link_url: link.short_url }).eq('id', row.id)
    row = { ...row, razorpay_payment_link_id: link.id, payment_link_url: link.short_url }
  }
  const res = await applyCapturedPayment(row, payment, { source: 'link' })
  return res.warnings
}
