/**
 * Multi-row operations that must be atomic. Each runs in one MySQL transaction (./tx.ts) and locks
 * the rows its decision depends on before reading them, so concurrent requests queue instead of
 * interleaving:
 *   - booking and rescheduling lock the doctor row, then check for overlaps (no double booking);
 *   - refunds and payment-state changes lock the payment row;
 *   - document numbers come from an atomic counter upsert, after locking the payment or refund;
 *   - rate limits are one atomic upsert.
 *
 * Every function takes the connection last so tests can pass their own database.
 */
import { randomUUID } from 'node:crypto'
import { and, eq, gt, inArray, lt, ne, sql, sum } from 'drizzle-orm'
import { db as appDb } from './index'
import type { Conn, Tx } from './connection'
import { DbError, SLOT_TAKEN } from './errors'
import { affectedRows } from './mysql'
import { iso } from './time'
import { withTx } from './tx'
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

/** Statuses that occupy a slot. */
export const LIVE_STATUSES = ['held', 'confirmed'] as const

// ---------------------------------------------------------------------------
// Locks and the no-overlap rule
// ---------------------------------------------------------------------------

/**
 * Lock the doctor row for the rest of the transaction. Everything that makes an appointment occupy
 * a slot (new booking, reschedule, re-confirming) takes this lock first, so two of them for the
 * same doctor run one after the other and the overlap check below sees the other's row.
 */
export async function lockDoctor(tx: Tx, doctorId: string) {
  const [doctor] = await tx.select().from(doctors).where(eq(doctors.id, doctorId)).for('update')
  return doctor
}

/**
 * Throws DbError(SLOT_TAKEN) when [startAt, blockEnd) overlaps a live booking of the doctor
 * (isSlotTaken). Call with the doctor locked (lockDoctor). `exceptId` skips the row being moved.
 */
export async function assertNoOverlap(tx: Tx, p: { doctorId: string; startAt: string; blockEnd: string; exceptId?: string }) {
  const [clash] = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.doctor_id, p.doctorId),
        inArray(appointments.status, LIVE_STATUSES),
        lt(appointments.start_at, p.blockEnd),
        gt(appointments.block_end, p.startAt),
        p.exceptId ? ne(appointments.id, p.exceptId) : undefined,
      ),
    )
    .limit(1)
  if (clash) throw new DbError('invalid', SLOT_TAKEN)
}

async function lockPayment(tx: Tx, paymentId: string): Promise<Payment | undefined> {
  const [pay] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update')
  return pay
}

async function appointmentById(conn: Conn, id: string): Promise<Appointment> {
  const [row] = await conn.select().from(appointments).where(eq(appointments.id, id))
  if (!row) throw new DbError('not_found', 'appointment_not_found')
  return row
}

async function paymentById(conn: Conn, id: string): Promise<Payment | null> {
  const [row] = await conn.select().from(payments).where(eq(payments.id, id))
  return row ?? null
}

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

async function bookIn(tx: Tx, p: BookInput): Promise<Appointment> {
  const doctor = await lockDoctor(tx, p.doctorId)
  if (!doctor?.active) throw new DbError('not_found', 'doctor_not_found')
  const [service] = await tx
    .select()
    .from(services)
    .where(and(eq(services.id, p.serviceId), eq(services.active, true)))
  if (!service) throw new DbError('not_found', 'service_not_found')
  if (!service.modes.includes(p.mode)) throw new DbError('invalid', 'mode_not_offered')

  const now = iso()
  // Release holds that have run out for this doctor so they do not block the new booking.
  await tx
    .update(appointments)
    .set({ status: 'expired' })
    .where(and(eq(appointments.doctor_id, p.doctorId), eq(appointments.status, 'held'), lt(appointments.hold_expires_at, now)))

  const locale = p.locale ?? 'en'
  await tx
    .insert(patients)
    .values({ phone: p.phone, name: p.patientName, email: p.email || null, locale })
    .onDuplicateKeyUpdate({
      // A no-op update when contact details must stay as they are.
      set:
        p.updateContact === false
          ? { phone: sql`values(${patients.phone})` }
          : {
              name: sql`values(${patients.name})`,
              email: sql`coalesce(values(${patients.email}), ${patients.email})`,
              locale: sql`values(${patients.locale})`,
              updated_at: now,
            },
    })
  const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.phone, p.phone))
  if (!patient) throw new DbError('not_found', 'patient_not_found')

  const startAt = iso(p.startAt)
  const endAt = addMinutes(startAt, service.duration_min)
  const blockEnd = addMinutes(endAt, doctor.buffer_min)
  const status = p.paymentMode === 'online' && service.fee_paise > 0 ? 'held' : 'confirmed'

  await assertNoOverlap(tx, { doctorId: p.doctorId, startAt, blockEnd })

  const id = randomUUID()
  await tx.insert(appointments).values({
    id,
    doctor_id: p.doctorId,
    service_id: p.serviceId,
    patient_id: patient.id,
    mode: p.mode,
    start_at: startAt,
    end_at: endAt,
    block_end: blockEnd,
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
  return appointmentById(tx, id)
}

/**
 * Expire stale holds for the doctor, upsert the patient by phone and insert the appointment.
 * Online bookings with a fee start as `held` until paid; everything else is `confirmed`.
 * Throws DbError (service_not_found, doctor_not_found, mode_not_offered, or SLOT_TAKEN when the
 * slot is taken, which isSlotTaken() recognises).
 */
export async function bookAppointment(p: BookInput, conn: Conn = appDb): Promise<Appointment> {
  return withTx(conn, (tx) => bookIn(tx, p))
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
export async function rescheduleAppointment(
  p: { appointmentId: string; newStart: string | Date; holdMinutes: number; actor?: string | null; cancelledBy?: 'patient' | 'staff' | 'system' },
  conn: Conn = appDb,
): Promise<Appointment> {
  return withTx(conn, async (tx) => {
    // Lock the doctor before the appointment, the same order as every booking, so the two never
    // wait on each other in a cycle.
    const [peek] = await tx.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, p.appointmentId))
    if (!peek) throw new DbError('not_found', 'appointment_not_found')
    await lockDoctor(tx, peek.doctor_id)
    const [old] = await tx.select().from(appointments).where(eq(appointments.id, p.appointmentId)).for('update')
    if (!old) throw new DbError('not_found', 'appointment_not_found')
    if (old.status !== 'held' && old.status !== 'confirmed') throw new DbError('invalid', 'not_reschedulable')
    const now = iso()
    if (old.status === 'held' && old.hold_expires_at && old.hold_expires_at < now) throw new DbError('invalid', 'hold_expired')

    const [patient] = await tx.select().from(patients).where(eq(patients.id, old.patient_id))
    if (!patient) throw new DbError('not_found', 'appointment_not_found')

    await tx
      .update(appointments)
      .set({
        status: 'cancelled',
        cancelled_at: now,
        cancelled_by: p.cancelledBy ?? 'patient',
        cancel_reason: 'rescheduled',
        manage_token_hash: null,
        hold_expires_at: null,
      })
      .where(eq(appointments.id, old.id))

    const booked = await bookIn(tx, {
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

    await tx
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

    await tx.update(payments).set({ appointment_id: booked.id }).where(eq(payments.appointment_id, old.id))
    await tx.update(invoices).set({ appointment_id: booked.id }).where(eq(invoices.appointment_id, old.id))
    return appointmentById(tx, booked.id)
  })
}

/**
 * Confirm an appointment whose status is one of `from` (e.g. a hold, or a hold that expired before
 * the payment arrived), applying `set`. When the row did not occupy its slot any more (expired), the
 * slot is checked again under the doctor lock, as the SQLite trigger did: if someone else booked
 * the time meanwhile this throws DbError(SLOT_TAKEN). Returns false when the status was not in
 * `from` (another request got there first), true when this call confirmed it.
 */
export async function confirmAppointmentRow(
  p: { id: string; from: Appointment['status'][]; set?: Partial<Pick<Appointment, 'payment_mode'>> },
  conn: Conn = appDb,
): Promise<boolean> {
  return withTx(conn, async (tx) => {
    const [peek] = await tx.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, p.id))
    if (!peek) return false
    await lockDoctor(tx, peek.doctor_id)
    const [row] = await tx.select().from(appointments).where(eq(appointments.id, p.id)).for('update')
    if (!row || !p.from.includes(row.status)) return false
    if (!(LIVE_STATUSES as readonly string[]).includes(row.status)) {
      await assertNoOverlap(tx, { doctorId: row.doctor_id, startAt: row.start_at, blockEnd: row.block_end, exceptId: row.id })
    }
    await tx
      .update(appointments)
      .set({ ...p.set, status: 'confirmed', hold_expires_at: null })
      .where(eq(appointments.id, p.id))
    return true
  })
}

/** Expire every hold that has run out. Returns how many were expired. */
export async function expireStaleHolds(conn: Conn = appDb): Promise<number> {
  return affectedRows(
    await conn
      .update(appointments)
      .set({ status: 'expired' })
      .where(and(eq(appointments.status, 'held'), lt(appointments.hold_expires_at, iso()))),
  )
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------
/** Counts a hit for `key` in a fixed window. Returns true while the call is allowed. */
export async function hitRateLimit(key: string, max: number, windowSeconds: number, conn: Conn = appDb): Promise<boolean> {
  return withTx(conn, async (tx) => {
    const now = new Date()
    const windowFloor = iso(now.getTime() - windowSeconds * 1000)
    // One atomic statement: a new key starts at 1; an expired window restarts at 1; otherwise +1.
    // MySQL applies ON DUPLICATE KEY assignments left to right, so `hits` must come first to
    // see the old window_start. Raw SQL because Drizzle's onDuplicateKeyUpdate emits the
    // assignments in table column order, which put window_start first and broke the reset.
    const ws = sql.identifier('window_start')
    const hits = sql.identifier('hits')
    await tx.execute(sql`
      insert into ${rate_limits} (${sql.identifier('key')}, ${ws}, ${hits})
      values (${key}, ${iso(now)}, 1)
      on duplicate key update
        ${hits} = if(${ws} < ${windowFloor}, 1, ${hits} + 1),
        ${ws} = if(${ws} < ${windowFloor}, values(${ws}), ${ws})`)
    const [row] = await tx.select({ hits: rate_limits.hits }).from(rate_limits).where(eq(rate_limits.key, key))
    return (row?.hits ?? 1) <= max
  })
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
export async function issueDocument(p: IssueDocumentInput, conn: Conn = appDb): Promise<{ created: boolean; invoice: Invoice }> {
  return withTx(conn, async (tx) => {
    // Lock the payment (or refund) so two requests for the same document queue here, and the
    // second finds the first one's invoice instead of taking another number.
    let existing: Invoice | undefined
    if (p.kind === 'invoice') {
      if (!p.paymentId) throw new DbError('invalid', 'payment_required')
      const [pay] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.id, p.paymentId)).for('update')
      if (!pay) throw new DbError('not_found', 'payment_not_found')
      ;[existing] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.payment_id, p.paymentId), eq(invoices.kind, 'invoice')))
    } else {
      if (!p.refundId) throw new DbError('invalid', 'refund_required')
      const [refund] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.id, p.refundId)).for('update')
      if (!refund) throw new DbError('not_found', 'refund_not_found')
      ;[existing] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.refund_id, p.refundId), eq(invoices.kind, 'credit_note')))
    }
    if (existing) return { created: false, invoice: existing }

    // The upsert locks the counter row until commit, so the value read back is this transaction's.
    await tx
      .insert(document_counters)
      .values({ series: p.series, fy: p.fy, last_no: 1 })
      .onDuplicateKeyUpdate({ set: { last_no: sql`${document_counters.last_no} + 1` } })
    const [counter] = await tx
      .select({ last_no: document_counters.last_no })
      .from(document_counters)
      .where(and(eq(document_counters.series, p.series), eq(document_counters.fy, p.fy)))
    if (!counter) throw new DbError('not_found', 'counter_not_found')
    const seq = counter.last_no

    const d = p.doc
    const id = randomUUID()
    await tx.insert(invoices).values({
      id,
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
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, id))
    if (!invoice) throw new DbError('not_found', 'invoice_not_found')
    return { created: true, invoice }
  })
}

// ---------------------------------------------------------------------------
// Refunds and payment state
// ---------------------------------------------------------------------------
async function refundedSoFar(conn: Conn, paymentId: string): Promise<number> {
  const [row] = await conn
    .select({ total: sum(refunds.amount_paise) })
    .from(refunds)
    .where(and(eq(refunds.payment_id, paymentId), ne(refunds.status, 'failed')))
  return Number(row?.total ?? 0)
}

/**
 * Reserve a refund before calling the payment provider, so two concurrent cancellations or clicks
 * can never refund more than was paid. Pass either an explicit `amount`, or a `targetTotal` to
 * have refunded in all (e.g. 50% of the payment), from which earlier refunds are subtracted.
 * Returns the new pending refund, or null when there is nothing left to refund.
 * Throws DbError (payment_not_found, payment_not_refundable, refund_exceeds_payment).
 */
export async function reserveRefund(
  p: { paymentId: string; amount?: number | null; targetTotal?: number | null; reason: string; createdBy?: string | null },
  conn: Conn = appDb,
): Promise<Refund | null> {
  return withTx(conn, async (tx) => {
    const pay = await lockPayment(tx, p.paymentId)
    if (!pay) throw new DbError('not_found', 'payment_not_found')
    if (pay.status !== 'captured' && pay.status !== 'partially_refunded') throw new DbError('invalid', 'payment_not_refundable')

    const done = await refundedSoFar(tx, p.paymentId)
    const amount = p.targetTotal != null ? Math.min(Math.max(p.targetTotal, 0), pay.amount_paise) - done : p.amount
    if (amount == null || amount <= 0) return null
    if (done + amount > pay.amount_paise) throw new DbError('invalid', 'refund_exceeds_payment')

    const id = randomUUID()
    await tx
      .insert(refunds)
      .values({ id, payment_id: p.paymentId, amount_paise: amount, status: 'pending', reason: p.reason.slice(0, 500), created_by: p.createdBy ?? null })
    const [refund] = await tx.select().from(refunds).where(eq(refunds.id, id))
    return refund ?? null
  })
}

/** Recompute payments.refunded_paise (initiated, not failed) and the refund status from refunds. */
export async function syncPaymentRefunds(paymentId: string, conn: Conn = appDb): Promise<Payment | null> {
  return withTx(conn, async (tx) => {
    const pay = await lockPayment(tx, paymentId)
    if (!pay) return null
    const total = await refundedSoFar(tx, paymentId)
    let status = pay.status
    if (status === 'captured' || status === 'partially_refunded' || status === 'refunded') {
      status = total >= pay.amount_paise ? 'refunded' : total > 0 ? 'partially_refunded' : 'captured'
    }
    await tx.update(payments).set({ refunded_paise: total, status }).where(eq(payments.id, paymentId))
    return paymentById(tx, paymentId)
  })
}

/**
 * Record a failed payment attempt. Counts each provider payment once (webhook replays do not
 * double count) and never downgrades a captured payment or a different authorized attempt.
 * Returns the updated payment, or null when the payment was left alone.
 */
export async function recordPaymentFailure(p: { id: string; providerPaymentId: string | null; reason: string }, conn: Conn = appDb): Promise<Payment | null> {
  return withTx(conn, async (tx) => {
    const pay = await lockPayment(tx, p.id)
    if (!pay) return null
    const eligible =
      pay.status === 'created' || pay.status === 'failed' || (pay.status === 'authorized' && pay.razorpay_payment_id === p.providerPaymentId)
    if (!eligible) return null
    const replay = pay.status === 'failed' && pay.razorpay_payment_id === p.providerPaymentId
    await tx
      .update(payments)
      .set({
        attempts: pay.attempts + (replay ? 0 : 1),
        status: 'failed',
        razorpay_payment_id: p.providerPaymentId ?? pay.razorpay_payment_id,
        failure_reason: p.reason.slice(0, 500),
      })
      .where(eq(payments.id, p.id))
    return paymentById(tx, p.id)
  })
}
