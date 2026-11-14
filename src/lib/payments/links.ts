import 'server-only'
import { randomUUID } from 'node:crypto'
import { serviceDb } from '@/lib/supabase/clients'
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
  const db = serviceDb()

  let appointment: { id: string; ref: string; patient_id: string } | null = null
  if (input.appointmentRef) {
    const { data } = await db.from('appointments').select('id, ref, patient_id').eq('ref', input.appointmentRef.toUpperCase()).maybeSingle()
    if (!data) throw new PaymentError('not_found', 'No booking with that reference.')
    appointment = data
  }

  // Patient by phone; new numbers become a patient record so invoices have a bill-to.
  let { data: patient } = await db.from('patients').select('id, name, email').eq('phone', input.phone).maybeSingle()
  if (!patient) {
    const ins = await db
      .from('patients')
      .insert({ phone: input.phone, name: input.name, email: input.email, locale: input.locale })
      .select('id, name, email')
      .single()
    if (ins.error) throw new Error(`patients insert: ${ins.error.message}`)
    patient = ins.data
  } else if (input.email && !patient.email) {
    await db.from('patients').update({ email: input.email }).eq('id', patient.id)
  }

  const id = randomUUID()
  const expiresAt = new Date(Date.now() + input.expiryDays * 86_400_000)
  const { error: insErr } = await db.from('payments').insert({
    id,
    appointment_id: appointment?.id ?? null,
    patient_id: patient.id,
    purpose: input.purpose,
    amount_paise: input.amountPaise,
    currency: 'INR',
    status: 'created',
    provider: 'razorpay',
    created_by: actor.id,
    link_expires_at: expiresAt.toISOString(),
  })
  if (insErr) throw new Error(`payments insert: ${insErr.message}`)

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
    await db.from('payments').update({ status: 'cancelled', failure_reason: `Link not created: ${message}`.slice(0, 500) }).eq('id', id)
    throw new PaymentError('provider_error', message)
  }

  await db.from('payments').update({ razorpay_payment_link_id: link.id, payment_link_url: link.short_url }).eq('id', id)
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
  const { data: row } = await serviceDb().from('payments').select('id, status, payment_link_url').eq('id', paymentId).maybeSingle()
  if (!row?.payment_link_url) throw new PaymentError('not_found')
  if (row.status !== 'created') throw new PaymentError('invalid', 'Only unpaid, active links can be re-sent.')
  const sent = await sendPaymentLinkMessages(paymentId)
  await audit(actor, 'payment_link.resend', 'payment', paymentId, { after: sent })
  return sent
}

export async function cancelPaymentLinkFor(paymentId: string, actor: Actor) {
  const db = serviceDb()
  const { data: row } = await db.from('payments').select('id, status, razorpay_payment_link_id').eq('id', paymentId).maybeSingle()
  if (!row?.razorpay_payment_link_id) throw new PaymentError('not_found')
  if (row.status !== 'created') throw new PaymentError('invalid', 'Only unpaid links can be cancelled.')
  try {
    await cancelPaymentLink(row.razorpay_payment_link_id)
  } catch (err) {
    throw new PaymentError('provider_error', err instanceof Error ? err.message : String(err))
  }
  await db.from('payments').update({ status: 'cancelled', failure_reason: 'Link cancelled by staff' }).eq('id', paymentId).eq('status', 'created')
  await audit(actor, 'payment_link.cancel', 'payment', paymentId, { before: { status: row.status }, after: { status: 'cancelled' } })
}
