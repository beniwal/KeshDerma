import 'server-only'
import { and, eq, isNull } from 'drizzle-orm'
import { db, invoices, payments, refunds } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { env } from '@/lib/env'
import { receptionWhatsapp } from '@/lib/integration-settings'
import { href } from '@/i18n/config'
import { tx } from '@/lib/i18n-text'
import { formatDate, formatINR } from '@/lib/format'
import { notifyEmail, notifyWhatsApp } from '@/lib/notify'
import { pushToStaff } from '@/lib/notify/staff-push'
import { pushToPatient } from '@/lib/notify/patient-push'
import {
  conflictRefundNote,
  paymentLinkEmail,
  paymentLinkWhatsAppParams,
  paymentReceivedEmail,
  paymentReceivedWhatsAppParams,
  refundNoticeEmail,
  slotConflictEmail,
} from '@/lib/notify/templates/payments'
import { paymentLinkButtonSuffix } from '@/lib/razorpay/client'
import { getInvoicePdf, invoiceDownloadUrl, invoiceFileName } from '@/lib/invoices'
import { loadPaymentContext } from './data'

/** Short alert to reception's WhatsApp (when configured), the admin app and the server log. */
export async function alertStaff(text: string): Promise<void> {
  console.warn(`[payments:alert] ${text}`)
  await pushToStaff({ kind: 'payment_issue', body: text })
  const reception = await receptionWhatsapp()
  if (reception) {
    await notifyWhatsApp(reception, 'staff_alert', [text.slice(0, 900)]).catch(() => undefined)
  }
}

/**
 * Send the receipt once per payment: WhatsApp payment_received [name, amount, invoice number]
 * and, when the patient has an email, the receipt email with the invoice PDF attached.
 * The receipt_sent_at claim makes concurrent webhook + checkout paths send it only once.
 */
export async function sendPaymentReceipt(paymentId: string): Promise<boolean> {
  const claimed = affectedRows(
    await db
      .update(payments)
      .set({ receipt_sent_at: iso() })
      .where(and(eq(payments.id, paymentId), isNull(payments.receipt_sent_at))),
  )
  if (!claimed) return false
  try {
    const ctx = await loadPaymentContext(paymentId)
    if (ctx?.patient) await pushToPatient(ctx.patient, 'payment_received', { appointmentId: ctx.payment.appointment_id, paymentId })
    return await deliverReceipt(paymentId)
  } catch (err) {
    // Release the claim so a webhook retry can send it.
    await db.update(payments).set({ receipt_sent_at: null }).where(eq(payments.id, paymentId))
    throw err
  }
}

/** Staff "resend receipt / invoice": sends again regardless of the once-only claim. */
export async function resendPaymentReceipt(paymentId: string): Promise<boolean> {
  const sent = await deliverReceipt(paymentId)
  if (sent) await db.update(payments).set({ receipt_sent_at: iso() }).where(eq(payments.id, paymentId))
  return sent
}

async function deliverReceipt(paymentId: string): Promise<boolean> {
  const ctx = await loadPaymentContext(paymentId)
  if (!ctx?.patient) return false
  const { payment, patient, appointment, service, locale } = ctx
  const [invoice] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.payment_id, paymentId), eq(invoices.kind, 'invoice')))
    .limit(1)
  const number = invoice?.number ?? `KD-${payment.id.slice(0, 8).toUpperCase()}`
  const links = { appointmentId: payment.appointment_id, paymentId }
  await notifyWhatsApp(
    patient.phone,
    'payment_received',
    paymentReceivedWhatsAppParams(locale, { name: patient.name, amountPaise: payment.amount_paise, receiptNumber: number }),
    links,
    { language: locale },
  )
  if (patient.email) {
    const msg = await paymentReceivedEmail(locale, {
      name: patient.name,
      amountPaise: payment.amount_paise,
      invoiceNumber: number,
      purpose: service ? tx(service.name, locale) : payment.purpose,
      appointmentAt: appointment?.start_at ?? null,
      method: payment.method,
      providerPaymentId: payment.razorpay_payment_id,
      invoiceUrl: invoice ? invoiceDownloadUrl(invoice.id) : null,
    })
    const attachments = invoice
      ? [{ filename: invoiceFileName(invoice), content: await getInvoicePdf(invoice), contentType: 'application/pdf' }]
      : []
    await notifyEmail(patient.email, 'payment_received', { ...msg, attachments }, links)
  }
  return true
}

/** Refund notice by email (once per refund, claimed with refunds.notified_at). */
export async function sendRefundNotice(refundId: string): Promise<boolean> {
  const claimed = affectedRows(
    await db
      .update(refunds)
      .set({ notified_at: iso() })
      .where(and(eq(refunds.id, refundId), isNull(refunds.notified_at))),
  )
  if (!claimed) return false
  const [refund] = await db.select().from(refunds).where(eq(refunds.id, refundId))
  if (!refund) return false
  const ctx = await loadPaymentContext(refund.payment_id)
  if (ctx?.patient) await pushToPatient(ctx.patient, 'refund', { appointmentId: ctx.payment.appointment_id, paymentId: ctx.payment.id })
  if (!ctx?.patient?.email || ctx.patient.deleted_at) return false
  const [creditNote] = await db.select({ number: invoices.number }).from(invoices).where(eq(invoices.refund_id, refundId)).limit(1)
  const msg = await refundNoticeEmail(ctx.locale, {
    name: ctx.patient.name,
    amountPaise: refund.amount_paise,
    reason: refund.reason,
    creditNoteNumber: creditNote?.number ?? null,
    providerPaymentId: ctx.payment.razorpay_payment_id,
  })
  await notifyEmail(ctx.patient.email, 'refund_notice', msg, { appointmentId: ctx.payment.appointment_id, paymentId: ctx.payment.id })
  return true
}

/** Tell the patient their paid slot was taken after the hold ended and a full refund is on its way. */
export async function notifySlotConflict(paymentId: string, refundedPaise: number): Promise<void> {
  const ctx = await loadPaymentContext(paymentId)
  if (!ctx?.patient) return
  const { patient, appointment, service, locale, payment } = ctx
  const links = { appointmentId: payment.appointment_id, paymentId }
  const when = appointment ? formatDate(appointment.start_at, 'dateTime', locale) : ''
  await notifyWhatsApp(patient.phone, 'cancelled', [patient.name, when, await conflictRefundNote(locale, refundedPaise)], links, {
    language: locale,
  })
  if (patient.email) {
    const rebookUrl = `${env.siteUrl}${href(locale, '/book')}${service ? `?service=${encodeURIComponent(service.slug)}` : ''}`
    await notifyEmail(patient.email, 'slot_conflict_refund', await slotConflictEmail(locale, { name: patient.name, amountPaise: refundedPaise, rebookUrl }), links)
  }
  await alertStaff(
    `Paid slot no longer free for booking ${appointment?.ref ?? '?'} (${patient.name}). Full refund of ${formatINR(refundedPaise)} started automatically.`,
  )
}

/** WhatsApp payment_link [name, amount, purpose] with the rzp.io suffix as the button, plus optional email. */
export async function sendPaymentLinkMessages(paymentId: string, locale?: 'en' | 'hi'): Promise<{ whatsapp: boolean; email: boolean }> {
  const ctx = await loadPaymentContext(paymentId)
  const url = ctx?.payment.payment_link_url
  if (!ctx?.patient || !url) return { whatsapp: false, email: false }
  const lang = locale ?? ctx.locale
  const { payment, patient } = ctx
  const links = { appointmentId: payment.appointment_id, paymentId }
  const wa = await notifyWhatsApp(
    patient.phone,
    'payment_link',
    paymentLinkWhatsAppParams(lang, { name: patient.name, amountPaise: payment.amount_paise, purpose: payment.purpose }),
    links,
    { buttonUrlSuffix: paymentLinkButtonSuffix(url), language: lang },
  )
  let email = false
  if (patient.email) {
    const res = await notifyEmail(
      patient.email,
      'payment_link',
      await paymentLinkEmail(lang, {
        name: patient.name,
        amountPaise: payment.amount_paise,
        purpose: payment.purpose,
        url,
        expiresAt: payment.link_expires_at,
      }),
      links,
    )
    email = res.ok
  }
  return { whatsapp: wa.ok, email }
}
