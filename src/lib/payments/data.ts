import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { isLocale, type Locale } from '@/i18n/config'
import type { Database } from '@/lib/supabase/database.types'

export type PaymentRow = Database['public']['Tables']['payments']['Row']
export type RefundRow = Database['public']['Tables']['refunds']['Row']
export type InvoiceRow = Database['public']['Tables']['invoices']['Row']
export type AppointmentRow = Database['public']['Tables']['appointments']['Row']

export type Actor = { id: string; email: string }

/** Error with a stable code that callers map to a message. */
export class PaymentError extends Error {
  constructor(
    readonly code:
      | 'payments_disabled'
      | 'not_found'
      | 'not_held'
      | 'not_online'
      | 'no_fee'
      | 'hold_expired'
      | 'not_refundable'
      | 'refund_exceeds_payment'
      | 'provider_error'
      | 'no_provider_payment'
      | 'already_paid'
      | 'invalid',
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'PaymentError'
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)

export const APPOINTMENT_SELECT =
  'id, ref, status, mode, start_at, end_at, hold_expires_at, payment_mode, fee_paise, locale, patient_id, service_id, doctor_id, services(id, slug, name, sac_code, gst_rate), patients(id, name, phone, email, locale)'

export async function loadAppointment(where: { id: string } | { ref: string }) {
  const db = serviceDb()
  const q = db.from('appointments').select(APPOINTMENT_SELECT)
  const { data, error } = await ('id' in where ? q.eq('id', where.id) : q.eq('ref', where.ref.toUpperCase())).maybeSingle()
  if (error) throw new Error(`appointments: ${error.message}`)
  return data
}
export type LoadedAppointment = NonNullable<Awaited<ReturnType<typeof loadAppointment>>>

export async function loadPayment(id: string): Promise<PaymentRow | null> {
  const { data, error } = await serviceDb().from('payments').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`payments: ${error.message}`)
  return data
}

/** Everything needed to describe a payment to the patient: who, what, which language. */
export async function loadPaymentContext(paymentId: string) {
  const payment = await loadPayment(paymentId)
  if (!payment) return null
  const appointment = payment.appointment_id ? await loadAppointment({ id: payment.appointment_id }) : null
  let patient = appointment?.patients ?? null
  if (payment.patient_id && (!patient || patient.id !== payment.patient_id)) {
    const { data } = await serviceDb()
      .from('patients')
      .select('id, name, phone, email, locale')
      .eq('id', payment.patient_id)
      .maybeSingle()
    patient = data ?? patient
  }
  const rawLocale = appointment?.locale ?? patient?.locale
  const locale: Locale = isLocale(rawLocale) ? rawLocale : 'en'
  return { payment, appointment, patient, service: appointment?.services ?? null, locale }
}
export type PaymentContext = NonNullable<Awaited<ReturnType<typeof loadPaymentContext>>>

export const PAID_STATUSES = ['captured', 'partially_refunded', 'refunded'] as const
