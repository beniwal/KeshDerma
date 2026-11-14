import 'server-only'
import { and, eq } from 'drizzle-orm'
import { db, appointments, patients, payment_events, payments } from '@/lib/db'
import { iso } from '@/lib/db/time'
import type { Json } from '@/lib/db/types'
import { audit } from '@/lib/audit'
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
  return processOnce(dbEventStore, eventId, event, dispatchEvent)
}

const dbEventStore: EventStore<RazorpayWebhookEvent> = {
  async insertIfAbsent(id, event) {
    // The event id is the primary key: a redelivery inserts nothing.
    const inserted = db
      .insert(payment_events)
      .values({ id, event: event.event, payload: event as unknown as Json })
      .onConflictDoNothing()
      .returning({ id: payment_events.id })
      .all()
    return inserted.length > 0
  },
  async processedAt(id) {
    const row = db.select({ processed_at: payment_events.processed_at }).from(payment_events).where(eq(payment_events.id, id)).get()
    return row?.processed_at ?? null
  },
  async markProcessed(id, warnings) {
    db.update(payment_events)
      .set({ processed_at: iso(), error: warnings.length ? `warnings: ${warnings.join('; ')}`.slice(0, 2000) : null })
      .where(eq(payment_events.id, id))
      .run()
  },
  async markFailed(id, message) {
    db.update(payment_events).set({ error: message.slice(0, 2000) }).where(eq(payment_events.id, id)).run()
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
      const cancelled = db
        .update(payments)
        .set({ status: 'cancelled', failure_reason: event.event === 'payment_link.expired' ? 'Link expired' : 'Link cancelled' })
        .where(and(eq(payments.razorpay_payment_link_id, link.id), eq(payments.status, 'created')))
        .returning({ id: payments.id })
        .all()
      for (const r of cancelled) await audit(null, event.event, 'payment', r.id, {})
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
  const notes = notesOf(link.notes)
  let row: PaymentRow | null = db.select().from(payments).where(eq(payments.razorpay_payment_link_id, link.id)).get() ?? null
  if (!row && isUuid(link.reference_id)) {
    row = db.select().from(payments).where(eq(payments.id, link.reference_id)).get() ?? null
  }
  if (!row) row = await findPaymentRow(payment)
  if (!row) {
    // A link created in the Razorpay dashboard: record it so the money is accounted for.
    const phone = link.customer?.contact ?? null
    const patient = phone ? db.select({ id: patients.id }).from(patients).where(eq(patients.phone, phone)).get() : undefined
    row = db
      .insert(payments)
      .values({
        purpose: link.description || 'Payment link',
        amount_paise: link.amount,
        status: 'created',
        provider: 'razorpay',
        razorpay_payment_link_id: link.id,
        payment_link_url: link.short_url,
        patient_id: patient?.id ?? null,
      })
      .returning()
      .get()
  }

  const ref = notes.appointment_ref?.toUpperCase()
  if (ref && !row.appointment_id) {
    const appt = db
      .select({ id: appointments.id, patient_id: appointments.patient_id })
      .from(appointments)
      .where(eq(appointments.ref, ref))
      .get()
    if (appt) {
      const attached = db
        .update(payments)
        .set({ appointment_id: appt.id, patient_id: row.patient_id ?? appt.patient_id })
        .where(eq(payments.id, row.id))
        .returning()
        .get()
      if (attached) row = attached
    }
  }
  if (!row.razorpay_payment_link_id) {
    db.update(payments).set({ razorpay_payment_link_id: link.id, payment_link_url: link.short_url }).where(eq(payments.id, row.id)).run()
    row = { ...row, razorpay_payment_link_id: link.id, payment_link_url: link.short_url }
  }
  const res = await applyCapturedPayment(row, payment, { source: 'link' })
  return res.warnings
}
