/**
 * Multi-row operations that must be atomic. Each runs in one SQLite transaction (better-sqlite3
 * runs them synchronously, and the site is a single process), so no other write can interleave.
 * They are synchronous; awaiting them is harmless.
 *
 * Every function takes the connection last so tests can pass their own database.
 */
import { and, eq, lt, ne, sql, sum } from 'drizzle-orm'
import { db as appDb } from './index'
import type { DB } from './connection'
import { DbError } from './errors'
import { iso } from './time'
import {
  appointments,
  document_counters,
  doctors,
  invoices,
  patients,
  payments,
  rate_limits,
  refunds,
  services,
  type InvoiceLine,
  type InvoiceParty,
} from './schema'

export type Appointment = typeof appointments.$inferSelect
export type Payment = typeof payments.$inferSelect
export type Refund = typeof refunds.$inferSelect
export type Invoice = typeof invoices.$inferSelect

type ConsultMode = Appointment['mode']
type PaymentMode = Appointment['payment_mode']
type Source = Appointment['source']

const addMinutes = (at: string, minutes: number) => iso(new Date(at).getTime() + minutes * 60_000)

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------
export type BookInput = {
  doctorId: string
  serviceId: string
  startAt: string | Date
  mode: ConsultMode
  patientName: string
  phone: string
  email?: string | null
  concern?: string | null
  paymentMode: PaymentMode
  source: Source
  holdMinutes: number
  tokenHash: string | null
  createdBy?: string | null
  rescheduledFrom?: string | null
  locale?: 'en' | 'hi'
  /**
   * Whether this booking may change an existing patient's name, email and language. Only staff
   * bookings should: the public form never verifies the phone number, so anyone could otherwise
   * type a patient's number with their own email and receive that patient's confirmations,
   * receipts and manage links from then on. Defaults to true.
   */
  updateContact?: boolean
}

type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]

function bookIn(tx: Tx, p: BookInput): Appointment {
  const service = tx
    .select()
    .from(services)
    .where(and(eq(services.id, p.serviceId), eq(services.active, true)))
    .get()
  if (!service) throw new DbError('not_found', 'service_not_found')
  const doctor = tx
    .select()
    .from(doctors)
    .where(and(eq(doctors.id, p.doctorId), eq(doctors.active, true)))
    .get()
  if (!doctor) throw new DbError('not_found', 'doctor_not_found')
  if (!service.modes.includes(p.mode)) throw new DbError('invalid', 'mode_not_offered')

  const now = iso()
  // Release holds that have run out for this doctor so they do not block the new booking.
  tx.update(appointments)
    .set({ status: 'expired' })
    .where(and(eq(appointments.doctor_id, p.doctorId), eq(appointments.status, 'held'), lt(appointments.hold_expires_at, now)))
    .run()

  const locale = p.locale ?? 'en'
  const patient = tx
    .insert(patients)
    .values({ phone: p.phone, name: p.patientName, email: p.email || null, locale })
    .onConflictDoUpdate({
      target: patients.phone,
      // A no-op update when contact details must stay as they are: it still returns the id.
      set:
        p.updateContact === false
          ? { phone: sql`excluded.phone` }
          : {
              name: sql`excluded.name`,
              email: sql`coalesce(excluded.email, ${patients.email})`,
              locale: sql`excluded.locale`,
              updated_at: now,
            },
    })
    .returning({ id: patients.id })
    .get()

  const startAt = iso(p.startAt)
  const endAt = addMinutes(startAt, service.duration_min)
  const status = p.paymentMode === 'online' && service.fee_paise > 0 ? 'held' : 'confirmed'

  // The no-overlap trigger aborts here when the slot is taken (isSlotTaken).
  return tx
    .insert(appointments)
    .values({
      doctor_id: p.doctorId,
      service_id: p.serviceId,
      patient_id: patient.id,
      mode: p.mode,
      start_at: startAt,
      end_at: endAt,
      block_end: addMinutes(endAt, doctor.buffer_min),
      status,
      hold_expires_at: status === 'held' ? addMinutes(now, p.holdMinutes) : null,
      source: p.source,
      payment_mode: p.paymentMode,
      fee_paise: service.fee_paise,
      concern: p.concern || null,
      manage_token_hash: p.tokenHash,
      created_by: p.createdBy ?? null,
      rescheduled_from: p.rescheduledFrom ?? null,
      locale,
    })
    .returning()
    .get()
}

/**
 * Expire stale holds for the doctor, upsert the patient by phone and insert the appointment.
 * Online bookings with a fee start as `held` until paid; everything else is `confirmed`.
 * Throws DbError (service_not_found, doctor_not_found, mode_not_offered) or, when the slot is
 * taken, a SQLite error that isSlotTaken() recognises.
 */
export function bookAppointment(p: BookInput, conn: DB = appDb): Appointment {
  return conn.transaction((tx) => bookIn(tx, p), { behavior: 'immediate' })
}

/**
 * Move an appointment, atomically:
 *   1. cancel the old row (frees its slot and its manage token),
 *   2. book the new start (same patient, service, mode, payment mode, locale),
 *   3. keep the confirmed status and the original fee when the old booking was confirmed/paid,
 *   4. move payments and invoices to the new row.
 * If the new slot is taken nothing changes, so the patient never loses their original time.
 * Throws DbError (appointment_not_found, not_reschedulable, hold_expired) or a slot-taken error.
 */
export function rescheduleAppointment(
  p: { appointmentId: string; newStart: string | Date; holdMinutes: number; actor?: string | null; cancelledBy?: 'patient' | 'staff' | 'system' },
  conn: DB = appDb,
): Appointment {
  return conn.transaction(
    (tx) => {
      const old = tx.select().from(appointments).where(eq(appointments.id, p.appointmentId)).get()
      if (!old) throw new DbError('not_found', 'appointment_not_found')
      if (old.status !== 'held' && old.status !== 'confirmed') throw new DbError('invalid', 'not_reschedulable')
      const now = iso()
      if (old.status === 'held' && old.hold_expires_at && old.hold_expires_at < now) throw new DbError('invalid', 'hold_expired')

      const patient = tx.select().from(patients).where(eq(patients.id, old.patient_id)).get()
      if (!patient) throw new DbError('not_found', 'appointment_not_found')

      tx.update(appointments)
        .set({
          status: 'cancelled',
          cancelled_at: now,
          cancelled_by: p.cancelledBy ?? 'patient',
          cancel_reason: 'rescheduled',
          manage_token_hash: null,
          hold_expires_at: null,
        })
        .where(eq(appointments.id, old.id))
        .run()

      const booked = bookIn(tx, {
        doctorId: old.doctor_id,
        serviceId: old.service_id,
        startAt: p.newStart,
        mode: old.mode,
        patientName: patient.name,
        phone: patient.phone,
        email: patient.email,
        concern: old.concern,
        paymentMode: old.payment_mode,
        source: old.source,
        holdMinutes: p.holdMinutes,
        tokenHash: old.manage_token_hash,
        createdBy: p.actor ?? old.created_by,
        rescheduledFrom: old.id,
        locale: old.locale,
      })

      const fresh = tx
        .update(appointments)
        .set({
          status: old.status === 'confirmed' ? 'confirmed' : booked.status,
          hold_expires_at: old.status === 'confirmed' ? null : booked.hold_expires_at,
          fee_paise: old.fee_paise,
          internal_notes: old.internal_notes,
          previous_treatment: old.previous_treatment,
          intake_photos: old.intake_photos,
        })
        .where(eq(appointments.id, booked.id))
        .returning()
        .get()

      tx.update(payments).set({ appointment_id: fresh.id }).where(eq(payments.appointment_id, old.id)).run()
      tx.update(invoices).set({ appointment_id: fresh.id }).where(eq(invoices.appointment_id, old.id)).run()
      return fresh
    },
    { behavior: 'immediate' },
  )
}

/** Expire every hold that has run out. Returns how many were expired. */
export function expireStaleHolds(conn: DB = appDb): number {
  return conn
    .update(appointments)
    .set({ status: 'expired' })
    .where(and(eq(appointments.status, 'held'), lt(appointments.hold_expires_at, iso())))
    .run().changes
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------
/** Counts a hit for `key` in a fixed window. Returns true while the call is allowed. */
export function hitRateLimit(key: string, max: number, windowSeconds: number, conn: DB = appDb): boolean {
  return conn.transaction(
    (tx) => {
      const now = new Date()
      const windowFloor = iso(now.getTime() - windowSeconds * 1000)
      const row = tx.select().from(rate_limits).where(eq(rate_limits.key, key)).get()
      let hits = 1
      if (!row) {
        tx.insert(rate_limits).values({ key, window_start: iso(now), hits }).run()
      } else if (row.window_start < windowFloor) {
        tx.update(rate_limits).set({ window_start: iso(now), hits }).where(eq(rate_limits.key, key)).run()
      } else {
        hits = row.hits + 1
        tx.update(rate_limits).set({ hits }).where(eq(rate_limits.key, key)).run()
      }
      return hits <= max
    },
    { behavior: 'immediate' },
  )
}

// ---------------------------------------------------------------------------
// Invoices and credit notes
// ---------------------------------------------------------------------------
export type IssueDocumentInput = {
  kind: 'invoice' | 'credit_note'
  series: string
  fy: string
  prefix: string
  paymentId: string | null
  refundId: string | null
  doc: {
    original_invoice_id?: string | null
    appointment_id?: string | null
    patient_id?: string | null
    seller: InvoiceParty
    bill_to: InvoiceParty
    place_of_supply?: string | null
    line_items: InvoiceLine[]
    subtotal_paise: number
    cgst_paise?: number
    sgst_paise?: number
    igst_paise?: number
    total_paise: number
    issued_at?: string
  }
}

/**
 * Issue an invoice (per payment) or credit note (per refund). Returns the existing document when
 * there is one; otherwise takes the next number in the series and inserts it in the same
 * transaction, so numbers have no gaps.
 */
export function issueDocument(p: IssueDocumentInput, conn: DB = appDb): { created: boolean; invoice: Invoice } {
  return conn.transaction(
    (tx) => {
      let existing: Invoice | undefined
      if (p.kind === 'invoice') {
        if (!p.paymentId) throw new DbError('invalid', 'payment_required')
        if (!tx.select({ id: payments.id }).from(payments).where(eq(payments.id, p.paymentId)).get()) {
          throw new DbError('not_found', 'payment_not_found')
        }
        existing = tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.payment_id, p.paymentId), eq(invoices.kind, 'invoice')))
          .get()
      } else {
        if (!p.refundId) throw new DbError('invalid', 'refund_required')
        if (!tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.id, p.refundId)).get()) {
          throw new DbError('not_found', 'refund_not_found')
        }
        existing = tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.refund_id, p.refundId), eq(invoices.kind, 'credit_note')))
          .get()
      }
      if (existing) return { created: false, invoice: existing }

      const { last_no: seq } = tx
        .insert(document_counters)
        .values({ series: p.series, fy: p.fy, last_no: 1 })
        .onConflictDoUpdate({ target: [document_counters.series, document_counters.fy], set: { last_no: sql`${document_counters.last_no} + 1` } })
        .returning({ last_no: document_counters.last_no })
        .get()

      const d = p.doc
      const invoice = tx
        .insert(invoices)
        .values({
          number: p.prefix + String(seq).padStart(4, '0'),
          series: p.series,
          fy: p.fy,
          seq,
          kind: p.kind,
          original_invoice_id: d.original_invoice_id || null,
          payment_id: p.paymentId,
          refund_id: p.refundId,
          appointment_id: d.appointment_id || null,
          patient_id: d.patient_id || null,
          seller: d.seller ?? {},
          bill_to: d.bill_to ?? {},
          place_of_supply: d.place_of_supply ?? null,
          line_items: d.line_items ?? [],
          subtotal_paise: d.subtotal_paise,
          cgst_paise: d.cgst_paise ?? 0,
          sgst_paise: d.sgst_paise ?? 0,
          igst_paise: d.igst_paise ?? 0,
          total_paise: d.total_paise,
          issued_at: d.issued_at ? iso(d.issued_at) : iso(),
        })
        .returning()
        .get()
      return { created: true, invoice }
    },
    { behavior: 'immediate' },
  )
}

// ---------------------------------------------------------------------------
// Refunds and payment state
// ---------------------------------------------------------------------------
function refundedSoFar(tx: Tx | DB, paymentId: string): number {
  const row = tx
    .select({ total: sum(refunds.amount_paise) })
    .from(refunds)
    .where(and(eq(refunds.payment_id, paymentId), ne(refunds.status, 'failed')))
    .get()
  return Number(row?.total ?? 0)
}

/**
 * Reserve a refund before calling the payment provider, so two concurrent cancellations or clicks
 * can never refund more than was paid. Pass either an explicit `amount`, or a `targetTotal` to
 * have refunded in all (e.g. 50% of the payment), from which earlier refunds are subtracted.
 * Returns the new pending refund, or null when there is nothing left to refund.
 * Throws DbError (payment_not_found, payment_not_refundable, refund_exceeds_payment).
 */
export function reserveRefund(
  p: { paymentId: string; amount?: number | null; targetTotal?: number | null; reason: string; createdBy?: string | null },
  conn: DB = appDb,
): Refund | null {
  return conn.transaction(
    (tx) => {
      const pay = tx.select().from(payments).where(eq(payments.id, p.paymentId)).get()
      if (!pay) throw new DbError('not_found', 'payment_not_found')
      if (pay.status !== 'captured' && pay.status !== 'partially_refunded') throw new DbError('invalid', 'payment_not_refundable')

      const done = refundedSoFar(tx, p.paymentId)
      const amount = p.targetTotal != null ? Math.min(Math.max(p.targetTotal, 0), pay.amount_paise) - done : p.amount
      if (amount == null || amount <= 0) return null
      if (done + amount > pay.amount_paise) throw new DbError('invalid', 'refund_exceeds_payment')

      return tx
        .insert(refunds)
        .values({ payment_id: p.paymentId, amount_paise: amount, status: 'pending', reason: p.reason.slice(0, 500), created_by: p.createdBy ?? null })
        .returning()
        .get()
    },
    { behavior: 'immediate' },
  )
}

/** Recompute payments.refunded_paise (initiated, not failed) and the refund status from refunds. */
export function syncPaymentRefunds(paymentId: string, conn: DB = appDb): Payment | null {
  return conn.transaction(
    (tx) => {
      const pay = tx.select().from(payments).where(eq(payments.id, paymentId)).get()
      if (!pay) return null
      const total = refundedSoFar(tx, paymentId)
      let status = pay.status
      if (status === 'captured' || status === 'partially_refunded' || status === 'refunded') {
        status = total >= pay.amount_paise ? 'refunded' : total > 0 ? 'partially_refunded' : 'captured'
      }
      return tx.update(payments).set({ refunded_paise: total, status }).where(eq(payments.id, paymentId)).returning().get() ?? null
    },
    { behavior: 'immediate' },
  )
}

/**
 * Record a failed payment attempt. Counts each provider payment once (webhook replays do not
 * double count) and never downgrades a captured payment or a different authorized attempt.
 * Returns the updated payment, or null when the payment was left alone.
 */
export function recordPaymentFailure(p: { id: string; providerPaymentId: string | null; reason: string }, conn: DB = appDb): Payment | null {
  return conn.transaction(
    (tx) => {
      const pay = tx.select().from(payments).where(eq(payments.id, p.id)).get()
      if (!pay) return null
      const eligible =
        pay.status === 'created' || pay.status === 'failed' || (pay.status === 'authorized' && pay.razorpay_payment_id === p.providerPaymentId)
      if (!eligible) return null
      const replay = pay.status === 'failed' && pay.razorpay_payment_id === p.providerPaymentId
      return (
        tx
          .update(payments)
          .set({
            attempts: pay.attempts + (replay ? 0 : 1),
            status: 'failed',
            razorpay_payment_id: p.providerPaymentId ?? pay.razorpay_payment_id,
            failure_reason: p.reason.slice(0, 500),
          })
          .where(eq(payments.id, p.id))
          .returning()
          .get() ?? null
      )
    },
    { behavior: 'immediate' },
  )
}
