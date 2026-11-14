import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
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
  const db = serviceDb()
  const { data: appt } = await db
    .from('appointments')
    .select('id, ref, status, patient_id, fee_paise, services(name)')
    .eq('ref', input.ref.toUpperCase())
    .maybeSingle()
  if (!appt) throw new PaymentError('not_found', 'No booking with that reference.')
  if (!['confirmed', 'completed'].includes(appt.status)) {
    throw new PaymentError('invalid', `This booking is ${appt.status}; desk payments are for confirmed or completed visits.`)
  }
  const { data: paid } = await db
    .from('payments')
    .select('id')
    .eq('appointment_id', appt.id)
    .in('status', ['captured', 'partially_refunded', 'authorized'])
    .limit(1)
  if (paid?.length) throw new PaymentError('already_paid', 'This booking already has a payment recorded.')

  const purpose = appt.services ? tx(appt.services.name, 'en') : 'Consultation'
  const { data: row, error } = await db
    .from('payments')
    .insert({
      appointment_id: appt.id,
      patient_id: appt.patient_id,
      purpose: input.note ? `${purpose} (${input.note.slice(0, 80)})` : purpose,
      amount_paise: input.amountPaise,
      currency: 'INR',
      status: 'captured',
      method: input.method,
      provider: input.method === 'cash' ? 'cash' : 'manual',
      paid_at: new Date().toISOString(),
      created_by: actor.id,
    })
    .select('*')
    .single()
  if (error) throw new Error(`payments insert: ${error.message}`)
  await audit(actor, 'payment.record_desk', 'payment', row.id, {
    after: { ref: appt.ref, amount_paise: input.amountPaise, method: input.method, provider: row.provider },
  })
  await finalizeCapturedPayment(row.id)
  return row
}
