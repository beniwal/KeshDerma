import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { db, appointments, patients, payments } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { env } from '@/lib/env'
import { audit } from '@/lib/audit'
import { cancelPaymentLink, createPaymentLink, RazorpayError } from '@/lib/razorpay/client'
import { razorpayMode } from '@/lib/razorpay/config'
import { PaymentError, type Actor } from './data'
import { sendPaymentLinkMessages } from './notifications'

export type PaymentLinkInput = {
  name: string
  phone: string
  email: string | null
  amountPaise: number
  purpose: string
  appointmentRef: string | null
  expiryDays: number
  locale: 'en' | 'hi'
}

/**
 * Create a Razorpay payment link for a patient and send it on WhatsApp (and email when given).
 * The payments row is written first (status created) and its id is the link's reference_id, so a
 * payment_link.paid webhook always finds it even if this request fails half-way.
 */
export async function createPaymentLinkFor(input: PaymentLinkInput, actor: Actor) {
  if (razorpayMode() === 'disabled') throw new PaymentError('payments_disabled')

  let appointment: { id: string; ref: string; patient_id: string } | null = null
  if (input.appointmentRef) {
    const row = db
      .select({ id: appointments.id, ref: appointments.ref, patient_id: appointments.patient_id })
      .from(appointments)
      .where(eq(appointments.ref, input.appointmentRef.toUpperCase()))
      .get()
    if (!row) throw new PaymentError('not_found', 'No booking with that reference.')
    appointment = row
  }

  // Patient by phone; new numbers become a patient record so invoices have a bill-to.
  const patientColumns = { id: patients.id, name: patients.name, email: patients.email }
  let patient = db.select(patientColumns).from(patients).where(eq(patients.phone, input.phone)).get()
  if (!patient) {
    patient = db
      .insert(patients)
      .values({ phone: input.phone, name: input.name, email: input.email, locale: input.locale })
      .returning(patientColumns)
      .get()
  } else if (input.email && !patient.email) {
    db.update(patients).set({ email: input.email }).where(eq(patients.id, patient.id)).run()
  }

  const id = randomUUID()
  const expiresAt = new Date(Date.now() + input.expiryDays * 86_400_000)
  db.insert(payments)
    .values({
      id,
      appointment_id: appointment?.id ?? null,
      patient_id: patient.id,
      purpose: input.purpose,
      amount_paise: input.amountPaise,
      currency: 'INR',
      status: 'created',
      provider: 'razorpay',
      created_by: actor.id,
      link_expires_at: iso(expiresAt),
    })
    .run()

  let link
  try {
    link = await createPaymentLink({
      amount: input.amountPaise,
      currency: 'INR',
      description: input.purpose.slice(0, 2048),
      reference_id: id,
      customer: { name: input.name, contact: input.phone, ...(input.email ? { email: input.email } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: true,
      callback_url: `${env.siteUrl}/api/razorpay/callback?kind=link&locale=${input.locale}`,
      callback_method: 'get',
      expire_by: Math.floor(expiresAt.getTime() / 1000),
      notes: {
        kd_payment_id: id,
        purpose: input.purpose.slice(0, 250),
        ...(appointment ? { appointment_ref: appointment.ref } : {}),
      },
    })
  } catch (err) {
    const message = err instanceof RazorpayError ? err.message : err instanceof Error ? err.message : String(err)
    db.update(payments)
      .set({ status: 'cancelled', failure_reason: `Link not created: ${message}`.slice(0, 500) })
      .where(eq(payments.id, id))
      .run()
    throw new PaymentError('provider_error', message)
  }

  db.update(payments).set({ razorpay_payment_link_id: link.id, payment_link_url: link.short_url }).where(eq(payments.id, id)).run()
  await audit(actor, 'payment_link.create', 'payment', id, {
    after: {
      razorpay_payment_link_id: link.id,
      amount_paise: input.amountPaise,
      purpose: input.purpose,
      phone: input.phone,
      appointment_ref: appointment?.ref ?? null,
      expires_at: expiresAt.toISOString(),
    },
  })
  const sent = await sendPaymentLinkMessages(id, input.locale)
  return { paymentId: id, shortUrl: link.short_url, sent }
}

export async function resendPaymentLink(paymentId: string, actor: Actor) {
  const row = db
    .select({ id: payments.id, status: payments.status, payment_link_url: payments.payment_link_url })
    .from(payments)
    .where(eq(payments.id, paymentId))
    .get()
  if (!row?.payment_link_url) throw new PaymentError('not_found')
  if (row.status !== 'created') throw new PaymentError('invalid', 'Only unpaid, active links can be re-sent.')
  const sent = await sendPaymentLinkMessages(paymentId)
  await audit(actor, 'payment_link.resend', 'payment', paymentId, { after: sent })
  return sent
}

export async function cancelPaymentLinkFor(paymentId: string, actor: Actor) {
  const row = db
    .select({ id: payments.id, status: payments.status, razorpay_payment_link_id: payments.razorpay_payment_link_id })
    .from(payments)
    .where(eq(payments.id, paymentId))
    .get()
  if (!row?.razorpay_payment_link_id) throw new PaymentError('not_found')
  if (row.status !== 'created') throw new PaymentError('invalid', 'Only unpaid links can be cancelled.')
  try {
    await cancelPaymentLink(row.razorpay_payment_link_id)
  } catch (err) {
    throw new PaymentError('provider_error', err instanceof Error ? err.message : String(err))
  }
  db.update(payments)
    .set({ status: 'cancelled', failure_reason: 'Link cancelled by staff' })
    .where(and(eq(payments.id, paymentId), eq(payments.status, 'created')))
    .run()
  await audit(actor, 'payment_link.cancel', 'payment', paymentId, { before: { status: row.status }, after: { status: 'cancelled' } })
}
