import 'server-only'
import { dictionaryFor } from '@/i18n/dictionaries'
import type { Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { env } from '@/lib/env'
import { formatDate, formatINR } from '@/lib/format'
import { emailLayout } from '@/lib/notify/email'

/**
 * Payment messages in English or Hindi (by the appointment's or patient's locale).
 * WhatsApp templates are positional; see src/lib/notify/whatsapp.ts for the variable order:
 *   payment_link      {{1}} name, {{2}} amount, {{3}} purpose; URL button suffix = short URL after "https://rzp.io/"
 *   payment_received  {{1}} name, {{2}} amount, {{3}} receipt (invoice) number
 */
type EmailMessage = { subject: string; html: string; text: string }

async function t(locale: Locale) {
  return (await dictionaryFor(locale)).payments
}

export async function methodLabel(method: string | null | undefined, locale: Locale): Promise<string> {
  const labels = (await t(locale)).methods
  if (!method) return labels.other
  return (labels as Record<string, string>)[method] ?? method
}

// ----------------------------------------------------------------------------- payment link

export function paymentLinkWhatsAppParams(locale: Locale, v: { name: string; amountPaise: number; purpose: string }): string[] {
  return [v.name, formatINR(v.amountPaise, locale), v.purpose]
}

export async function paymentLinkEmail(
  locale: Locale,
  v: { name: string; amountPaise: number; purpose: string; url: string; expiresAt: string | null },
): Promise<EmailMessage> {
  const m = (await t(locale)).notify
  const amount = formatINR(v.amountPaise, locale)
  const rows: [string, string][] = [
    [m.link.amount, amount],
    [m.link.purpose, v.purpose],
  ]
  if (v.expiresAt) rows.push([m.link.expires, formatDate(v.expiresAt, 'dateTime', locale)])
  const { html, text } = emailLayout({
    preheader: format(m.link.preheader, { amount }),
    heading: m.link.heading,
    intro: format(m.link.intro, { name: v.name, amount, purpose: v.purpose }),
    rows,
    cta: { label: format(m.link.cta, { amount }), url: v.url },
    footer: m.footer,
    siteUrl: env.siteUrl,
  })
  return { subject: m.link.subject, html, text }
}

// ----------------------------------------------------------------------------- receipt

export function paymentReceivedWhatsAppParams(
  locale: Locale,
  v: { name: string; amountPaise: number; receiptNumber: string },
): string[] {
  return [v.name, formatINR(v.amountPaise, locale), v.receiptNumber]
}

export async function paymentReceivedEmail(
  locale: Locale,
  v: {
    name: string
    amountPaise: number
    invoiceNumber: string
    purpose: string
    appointmentAt?: string | null
    method?: string | null
    providerPaymentId?: string | null
    invoiceUrl?: string | null
  },
): Promise<EmailMessage> {
  const m = (await t(locale)).notify
  const amount = formatINR(v.amountPaise, locale)
  const rows: [string, string][] = [
    [m.receipt.amount, amount],
    [m.receipt.invoice, v.invoiceNumber],
    [m.receipt.purpose, v.purpose],
  ]
  if (v.appointmentAt) rows.push([m.receipt.date, formatDate(v.appointmentAt, 'dateTime', locale)])
  if (v.method) rows.push([m.receipt.method, await methodLabel(v.method, locale)])
  if (v.providerPaymentId) rows.push([m.receipt.paymentId, v.providerPaymentId])
  const { html, text } = emailLayout({
    preheader: format(m.receipt.preheader, { amount }),
    heading: m.receipt.heading,
    intro: format(m.receipt.intro, { name: v.name, amount }),
    rows,
    cta: v.invoiceUrl ? { label: m.receipt.cta, url: v.invoiceUrl } : undefined,
    footer: m.footer,
    siteUrl: env.siteUrl,
  })
  return { subject: format(m.receipt.subject, { number: v.invoiceNumber }), html, text }
}

// ----------------------------------------------------------------------------- refunds

export async function refundNoticeEmail(
  locale: Locale,
  v: { name: string; amountPaise: number; reason?: string | null; creditNoteNumber?: string | null; providerPaymentId?: string | null },
): Promise<EmailMessage> {
  const m = (await t(locale)).notify
  const amount = formatINR(v.amountPaise, locale)
  const rows: [string, string][] = [[m.refund.amount, amount]]
  if (v.reason) rows.push([m.refund.reason, v.reason])
  if (v.creditNoteNumber) rows.push([m.refund.creditNote, v.creditNoteNumber])
  if (v.providerPaymentId) rows.push([m.refund.paymentId, v.providerPaymentId])
  const { html, text } = emailLayout({
    preheader: format(m.refund.preheader, { amount }),
    heading: m.refund.heading,
    intro: format(m.refund.intro, { name: v.name, amount }),
    rows,
    footer: m.footer,
    siteUrl: env.siteUrl,
  })
  return { subject: format(m.refund.subject, { amount }), html, text }
}

/** Refund note for the "cancelled" WhatsApp template ({{3}}) when a paid slot was no longer free. */
export async function conflictRefundNote(locale: Locale, amountPaise: number): Promise<string> {
  return format((await t(locale)).notify.conflict.refundNote, { amount: formatINR(amountPaise, locale) })
}

export async function slotConflictEmail(locale: Locale, v: { name: string; amountPaise: number; rebookUrl: string }): Promise<EmailMessage> {
  const m = (await t(locale)).notify
  const amount = formatINR(v.amountPaise, locale)
  const { html, text } = emailLayout({
    preheader: await conflictRefundNote(locale, v.amountPaise),
    heading: m.conflict.heading,
    intro: format(m.conflict.intro, { name: v.name, amount }),
    cta: { label: m.conflict.cta, url: v.rebookUrl },
    footer: m.footer,
    siteUrl: env.siteUrl,
  })
  return { subject: m.conflict.subject, html, text }
}
