import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { db, appointments, payments } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import { audit } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { finalizeCapturedPayment } from './capture'
import { PaymentError, type Actor } from './data'

export type DeskMethod = 'cash' | 'upi' | 'card'

/**
 * Record a payment taken at the reception desk for a pay-at-clinic booking.
 * Cash → provider "cash"; UPI/card on the clinic's own terminal → provider "manual".
 * The payment is captured immediately, the invoice is issued and the receipt sent.
 * The appointment's status is not changed.
 */
export async function recordDeskPayment(input: { ref: string; amountPaise: number; method: DeskMethod; note?: string | null }, actor: Actor) {
  const appt = await db.query.appointments.findFirst({
    columns: { id: true, ref: true, status: true, patient_id: true, fee_paise: true },
    with: { service: { columns: { name: true } } },
    where: eq(appointments.ref, input.ref.toUpperCase()),
  })
  if (!appt) throw new PaymentError('not_found', 'No booking with that reference.')
  if (!['confirmed', 'completed'].includes(appt.status)) {
    throw new PaymentError('invalid', `This booking is ${appt.status}; desk payments are for confirmed or completed visits.`)
  }
  const purpose = appt.service ? tx(appt.service.name, 'en') : 'Consultation'
  // Lock the appointment so two desk payments for the same booking queue: the second one sees the
  // first one's payment and is refused instead of recording the money twice.
  const row = await withTx(db, async (t) => {
    await t.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, appt.id)).for('update')
    const [paid] = await t
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.appointment_id, appt.id), inArray(payments.status, ['captured', 'partially_refunded', 'authorized'])))
      .limit(1)
    if (paid) throw new PaymentError('already_paid', 'This booking already has a payment recorded.')
    const id = randomUUID()
    await t.insert(payments).values({
      id,
      appointment_id: appt.id,
      patient_id: appt.patient_id,
      purpose: input.note ? `${purpose} (${input.note.slice(0, 80)})` : purpose,
      amount_paise: input.amountPaise,
      currency: 'INR',
      status: 'captured',
      method: input.method,
      provider: input.method === 'cash' ? 'cash' : 'manual',
      paid_at: iso(),
      created_by: actor.id,
    })
    const [inserted] = await t.select().from(payments).where(eq(payments.id, id))
    if (!inserted) throw new Error(`payments row ${id} not found after insert`)
    return inserted
  })
  await audit(actor, 'payment.record_desk', 'payment', row.id, {
    after: { ref: appt.ref, amount_paise: input.amountPaise, method: input.method, provider: row.provider },
  })
  await finalizeCapturedPayment(row.id)
  return row
}
