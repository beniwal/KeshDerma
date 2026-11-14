import 'server-only'
// Payments contract used by the booking workstream. Signatures are stable; see src/lib/payments/*.
import { createOrReuseOrder } from './orders'
import { refundAppointmentPayments } from './refunds'
import { listDocumentsForAppointment } from '@/lib/invoices'

export { PaymentError } from './data'

export type CheckoutInit = {
  /** Razorpay order id (or a "mock_..." id in development without keys). */
  orderId: string
  amountPaise: number
  currency: 'INR'
  /** Public key id for checkout.js; null in mock mode. */
  keyId: string | null
  mock: boolean
  /** Payment row id in our database. */
  paymentId: string
}

/**
 * Create (or reuse while the hold lasts) a Razorpay order for a held appointment.
 * The appointment must be held, online, with a fee, and its hold not expired; otherwise a
 * PaymentError is thrown with code not_found | not_held | not_online | no_fee | hold_expired |
 * payments_disabled (production without Razorpay keys: offer pay-at-clinic instead).
 * The amount always comes from the database (fee plus GST at the service rate; 0% by default).
 */
export async function createOrderForAppointment(appointmentId: string): Promise<CheckoutInit> {
  return createOrReuseOrder(appointmentId)
}

/**
 * Refund the captured payment(s) of an appointment by a percentage (0–100) of the amount paid.
 * Used when a patient or staff cancels. Returns the refunded amount in paise (0 when nothing to refund).
 * Per payment: floor(paid × percent / 100) − already refunded. Never throws for provider errors:
 * failures are logged, reception is alerted, and they are excluded from the returned amount.
 */
export async function refundForCancellation(
  appointmentId: string,
  percent: number,
  reason: string,
  actor?: { id: string; email: string } | null,
): Promise<{ refundedPaise: number }> {
  return refundAppointmentPayments(appointmentId, percent, reason, actor ?? null)
}

/** Invoices and receipts for an appointment, for the patient's manage page. */
export async function listAppointmentDocuments(appointmentId: string): Promise<{ id: string; number: string; kind: 'invoice' | 'credit_note'; totalPaise: number; issuedAt: string; downloadUrl: string }[]> {
  return listDocumentsForAppointment(appointmentId)
}
