import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { db, appointments, patients, payment_events, payments } from '@/lib/db'
import { isUniqueViolation } from '@/lib/db/errors'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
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
    // The event id is the primary key: a redelivery hits the duplicate key and inserts nothing.
    try {
      await db.insert(payment_events).values({ id, event: event.event, payload: event as unknown as Json })
      return true
    } catch (e) {
      if (!isUniqueViolation(e)) throw e
      return false
    }
  },
  async processedAt(id) {
    const [row] = await db.select({ processed_at: payment_events.processed_at }).from(payment_events).where(eq(payment_events.id, id))
    return row?.processed_at ?? null
  },
  async markProcessed(id, warnings) {
    await db
      .update(payment_events)
      .set({ processed_at: iso(), error: warnings.length ? `warnings: ${warnings.join('; ')}`.slice(0, 2000) : null })
      .where(eq(payment_events.id, id))
  },
  async markFailed(id, message) {
    await db.update(payment_events).set({ error: message.slice(0, 2000) }).where(eq(payment_events.id, id))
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
      const failureReason = event.event === 'payment_link.expired' ? 'Link expired' : 'Link cancelled'
      // Claim the still-unpaid rows under a lock so only the rows this call cancelled are audited.
      const cancelled = await withTx(db, async (tx) => {
        const open = and(eq(payments.razorpay_payment_link_id, link.id), eq(payments.status, 'created'))
        const rows = await tx.select({ id: payments.id }).from(payments).where(open).for('update')
        const ids = rows.map((r) => r.id)
        if (!ids.length) return []
        await tx
          .update(payments)
          .set({ status: 'cancelled', failure_reason: failureReason })
          .where(and(inArray(payments.id, ids), open))
        return ids
      })
      for (const id of cancelled) await audit(null, event.event, 'payment', id, {})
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
  const byLink = async () => (await db.select().from(payments).where(eq(payments.razorpay_payment_link_id, link.id)))[0] ?? null
  let row: PaymentRow | null = await byLink()
  if (!row && isUuid(link.reference_id)) {
    row = (await db.select().from(payments).where(eq(payments.id, link.reference_id)))[0] ?? null
  }
  if (!row) row = await findPaymentRow(payment)
  if (!row) {
    // A link created in the Razorpay dashboard: record it so the money is accounted for.
    const phone = link.customer?.contact ?? null
    const [patient] = phone ? await db.select({ id: patients.id }).from(patients).where(eq(patients.phone, phone)) : []
    const id = randomUUID()
    try {
      await db.insert(payments).values({
        id,
        purpose: link.description || 'Payment link',
        amount_paise: link.amount,
        status: 'created',
        provider: 'razorpay',
        razorpay_payment_link_id: link.id,
        payment_link_url: link.short_url,
        patient_id: patient?.id ?? null,
      })
      row = (await db.select().from(payments).where(eq(payments.id, id)))[0] ?? null
    } catch (e) {
      // A concurrent delivery of the same link recorded it first (razorpay_payment_link_id is unique).
      if (!isUniqueViolation(e)) throw e
      row = await byLink()
      if (!row) throw e
    }
    if (!row) throw new Error(`payments row for link ${link.id} not found after insert`)
  }

  const ref = notes.appointment_ref?.toUpperCase()
  if (ref && !row.appointment_id) {
    const [appt] = await db
      .select({ id: appointments.id, patient_id: appointments.patient_id })
      .from(appointments)
      .where(eq(appointments.ref, ref))
    if (appt) {
      const n = affectedRows(
        await db
          .update(payments)
          .set({ appointment_id: appt.id, patient_id: row.patient_id ?? appt.patient_id })
          .where(eq(payments.id, row.id)),
      )
      if (n) {
        const [attached] = await db.select().from(payments).where(eq(payments.id, row.id))
        if (attached) row = attached
      }
    }
  }
  if (!row.razorpay_payment_link_id) {
    await db.update(payments).set({ razorpay_payment_link_id: link.id, payment_link_url: link.short_url }).where(eq(payments.id, row.id))
    row = { ...row, razorpay_payment_link_id: link.id, payment_link_url: link.short_url }
  }
  const res = await applyCapturedPayment(row, payment, { source: 'link' })
  return res.warnings
}
