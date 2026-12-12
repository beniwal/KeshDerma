import 'server-only'
import { eq } from 'drizzle-orm'
import { db, appointments, patients, payments } from '@/lib/db'
import { isLocale, type Locale } from '@/i18n/config'
import type { Row } from '@/lib/db/types'

export type PaymentRow = Row<'payments'>
export type RefundRow = Row<'refunds'>
export type InvoiceRow = Row<'invoices'>
export type AppointmentRow = Row<'appointments'>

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

const PATIENT_COLUMNS = { id: true, name: true, phone: true, email: true, locale: true, deleted_at: true } as const

export async function loadAppointment(where: { id: string } | { ref: string }) {
  const appt = await db.query.appointments.findFirst({
    columns: {
      id: true,
      ref: true,
      status: true,
      mode: true,
      start_at: true,
      end_at: true,
      hold_expires_at: true,
      payment_mode: true,
      fee_paise: true,
      locale: true,
      patient_id: true,
      service_id: true,
      doctor_id: true,
    },
    with: {
      service: { columns: { id: true, slug: true, name: true, sac_code: true, gst_rate: true } },
      patient: { columns: PATIENT_COLUMNS },
    },
    where: 'id' in where ? eq(appointments.id, where.id) : eq(appointments.ref, where.ref.toUpperCase()),
  })
  return appt ?? null
}
export type LoadedAppointment = NonNullable<Awaited<ReturnType<typeof loadAppointment>>>

export async function loadPayment(id: string): Promise<PaymentRow | null> {
  const [row] = await db.select().from(payments).where(eq(payments.id, id))
  return row ?? null
}

/** Everything needed to describe a payment to the patient: who, what, which language. */
export async function loadPaymentContext(paymentId: string) {
  const payment = await loadPayment(paymentId)
  if (!payment) return null
  const appointment = payment.appointment_id ? await loadAppointment({ id: payment.appointment_id }) : null
  let patient = appointment?.patient ?? null
  if (payment.patient_id && (!patient || patient.id !== payment.patient_id)) {
    const row = await db.query.patients.findFirst({ columns: PATIENT_COLUMNS, where: eq(patients.id, payment.patient_id) })
    patient = row ?? patient
  }
  const rawLocale = appointment?.locale ?? patient?.locale
  const locale: Locale = isLocale(rawLocale) ? rawLocale : 'en'
  return { payment, appointment, patient, service: appointment?.service ?? null, locale }
}
export type PaymentContext = NonNullable<Awaited<ReturnType<typeof loadPaymentContext>>>

export const PAID_STATUSES = ['captured', 'partially_refunded', 'refunded'] as const
