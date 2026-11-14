import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { getClinicFresh } from '@/lib/settings'
import type { ClinicSettings } from '@/lib/settings-schema'
import { env } from '@/lib/env'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { audit } from '@/lib/audit'
import { signValue } from '@/lib/security/tokens'
import { downloadPrivate, putPrivateBytes } from '@/lib/storage'
import type { Json } from '@/lib/supabase/database.types'
import { loadPaymentContext, PAID_STATUSES, type InvoiceRow } from '@/lib/payments/data'
import { computeGst, computeGstInclusive, placeOfSupplyLabel, type GstTotals } from './gst'
import { documentFileName, documentFy, documentPrefix, documentStoragePath } from './numbering'
import { renderInvoicePdf, type PdfDocumentData, type PdfLine } from './pdf'

export type { InvoiceRow }

const DEFAULT_SAC = '999312'
const INVOICE_LINK_TTL = 7 * 24 * 3600

type Seller = PdfDocumentData['seller']

function sellerOf(clinic: ClinicSettings): Seller {
  const a = clinic.address
  return {
    name: clinic.name,
    legalName: clinic.legalName,
    address: [a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`].filter((l): l is string => Boolean(l && l.trim())),
    phone: clinic.phone,
    email: clinic.email,
    gstin: clinic.gstin || undefined,
    stateCode: a.stateCode,
  }
}

type IssueResult = { created: boolean; invoice: InvoiceRow }

async function issue(
  kind: 'invoice' | 'credit_note',
  paymentId: string,
  refundId: string | null,
  doc: Record<string, unknown>,
  issuedAt: Date,
): Promise<IssueResult> {
  const fy = documentFy(issuedAt)
  const series = kind === 'invoice' ? 'INV' : 'CN'
  const { data, error } = await serviceDb().rpc('issue_document', {
    p_kind: kind,
    p_series: series,
    p_fy: fy,
    p_prefix: documentPrefix(series, fy),
    p_payment_id: paymentId,
    // The function accepts null for an invoice; generated types mark it as a required uuid.
    p_refund_id: refundId as string,
    p_doc: { ...doc, issued_at: issuedAt.toISOString() } as Json,
  })
  if (error) throw new Error(`issue_document: ${error.message}`)
  return data as unknown as IssueResult
}

async function linesFor(ctx: NonNullable<Awaited<ReturnType<typeof loadPaymentContext>>>, clinic: ClinicSettings): Promise<GstTotals> {
  const { payment, appointment, service } = ctx
  const parties = { sellerStateCode: clinic.address.stateCode }
  const rate = Number(service?.gst_rate ?? 0)
  const sac = service?.sac_code || DEFAULT_SAC
  let description = payment.purpose
  if (appointment && service) {
    const mode = appointment.mode === 'video' ? 'Video consultation' : 'In-clinic consultation'
    description = `${tx(service.name, 'en')} - ${mode}, ${formatDate(appointment.start_at, 'dateTime', 'en')}`
    if (payment.razorpay_payment_link_id && payment.purpose && payment.purpose !== tx(service.name, 'en')) {
      description = `${payment.purpose} (booking ${appointment.ref})`
    }
  }
  // Online appointment orders charge fee + GST (GST-exclusive fee). Use that exact split when it
  // matches the amount paid; otherwise (links, desk payments) treat the amount as GST-inclusive.
  if (appointment && appointment.fee_paise > 0) {
    const exclusive = computeGst([{ description, sac, unitPaise: appointment.fee_paise, gstRate: rate }], parties)
    if (exclusive.totalPaise === payment.amount_paise) return exclusive
  }
  return computeGstInclusive({ description, sac, gstRate: rate, totalPaise: payment.amount_paise }, parties)
}

/**
 * Issue the invoice for a paid payment. Idempotent: one invoice per payment (enforced by the
 * database), and calling again returns the existing invoice. Also renders and stores the PDF.
 */
export async function createInvoiceForPayment(paymentId: string): Promise<InvoiceRow | null> {
  const db = serviceDb()
  const { data: existing } = await db.from('invoices').select('*').eq('payment_id', paymentId).eq('kind', 'invoice').maybeSingle()
  if (existing) {
    if (!existing.pdf_path) await ensureInvoicePdf(existing)
    return existing
  }
  const ctx = await loadPaymentContext(paymentId)
  if (!ctx) return null
  if (!(PAID_STATUSES as readonly string[]).includes(ctx.payment.status)) return null
  const clinic = await getClinicFresh()
  const totals = await linesFor(ctx, clinic)
  const { created, invoice } = await issue(
    'invoice',
    paymentId,
    null,
    {
      appointment_id: ctx.payment.appointment_id,
      patient_id: ctx.payment.patient_id ?? ctx.patient?.id ?? null,
      seller: sellerOf(clinic),
      bill_to: { name: ctx.patient?.name ?? 'Patient', phone: ctx.patient?.phone ?? null, email: ctx.patient?.email ?? null },
      place_of_supply: placeOfSupplyLabel(clinic.address.state, clinic.address.stateCode),
      line_items: totals.lines,
      subtotal_paise: totals.subtotalPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
    },
    new Date(),
  )
  if (created) {
    await audit(null, 'invoice.issue', 'invoice', invoice.id, {
      after: { number: invoice.number, payment_id: paymentId, total_paise: invoice.total_paise },
    })
  }
  if (!invoice.pdf_path) await ensureInvoicePdf(invoice)
  return invoice
}

/**
 * Issue a credit note for a processed refund, against the payment's invoice. Idempotent.
 * Returns null when the payment never had an invoice (e.g. refunded before confirmation).
 */
export async function createCreditNoteForRefund(refundId: string): Promise<InvoiceRow | null> {
  const db = serviceDb()
  const { data: existing } = await db.from('invoices').select('*').eq('refund_id', refundId).eq('kind', 'credit_note').maybeSingle()
  if (existing) {
    if (!existing.pdf_path) await ensureInvoicePdf(existing)
    return existing
  }
  const { data: refund } = await db.from('refunds').select('*').eq('id', refundId).maybeSingle()
  if (!refund || refund.status !== 'processed') return null
  const { data: original } = await db
    .from('invoices')
    .select('*')
    .eq('payment_id', refund.payment_id)
    .eq('kind', 'invoice')
    .maybeSingle()
  if (!original) return null
  const clinic = await getClinicFresh()
  const firstLine = (original.line_items as unknown as PdfLine[])[0]
  const totals = computeGstInclusive(
    {
      description: `Refund against invoice ${original.number}${firstLine ? ` - ${firstLine.description}` : ''}`,
      sac: firstLine?.sac ?? DEFAULT_SAC,
      gstRate: firstLine?.gstRate ?? 0,
      totalPaise: refund.amount_paise,
    },
    { sellerStateCode: clinic.address.stateCode },
  )
  const { created, invoice } = await issue(
    'credit_note',
    refund.payment_id,
    refundId,
    {
      original_invoice_id: original.id,
      appointment_id: original.appointment_id,
      patient_id: original.patient_id,
      seller: sellerOf(clinic),
      bill_to: original.bill_to,
      place_of_supply: original.place_of_supply,
      line_items: totals.lines,
      subtotal_paise: totals.subtotalPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
    },
    new Date(),
  )
  if (created) {
    await audit(null, 'credit_note.issue', 'invoice', invoice.id, {
      after: { number: invoice.number, refund_id: refundId, original: original.number, total_paise: invoice.total_paise },
    })
  }
  if (!invoice.pdf_path) await ensureInvoicePdf(invoice)
  return invoice
}

/** Assemble everything the PDF shows for a stored invoice row. */
async function pdfDataFor(inv: InvoiceRow): Promise<PdfDocumentData> {
  const db = serviceDb()
  const [{ data: payment }, { data: appointment }, { data: original }, { data: refund }] = await Promise.all([
    inv.payment_id
      ? db.from('payments').select('method, provider, razorpay_payment_id, paid_at, id').eq('id', inv.payment_id).maybeSingle()
      : Promise.resolve({ data: null }),
    inv.appointment_id
      ? db.from('appointments').select('ref, start_at').eq('id', inv.appointment_id).maybeSingle()
      : Promise.resolve({ data: null }),
    inv.original_invoice_id
      ? db.from('invoices').select('number').eq('id', inv.original_invoice_id).maybeSingle()
      : Promise.resolve({ data: null }),
    inv.refund_id ? db.from('refunds').select('reason').eq('id', inv.refund_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const seller = inv.seller as unknown as Seller
  const billTo = inv.bill_to as unknown as PdfDocumentData['billTo']
  return {
    kind: inv.kind === 'credit_note' ? 'credit_note' : 'invoice',
    number: inv.number,
    issuedAt: inv.issued_at,
    seller,
    billTo,
    placeOfSupply: inv.place_of_supply,
    lines: inv.line_items as unknown as PdfLine[],
    subtotalPaise: inv.subtotal_paise,
    cgstPaise: inv.cgst_paise,
    sgstPaise: inv.sgst_paise,
    igstPaise: inv.igst_paise,
    totalPaise: inv.total_paise,
    appointmentRef: appointment?.ref ?? null,
    appointmentAt: appointment?.start_at ?? null,
    paymentMethod: payment?.method ?? null,
    paymentProvider: payment?.provider ?? null,
    providerPaymentId: payment?.razorpay_payment_id ?? (payment ? `KD-${payment.id.slice(0, 8).toUpperCase()}` : null),
    paidAt: payment?.paid_at ?? null,
    originalInvoiceNumber: original?.number ?? null,
    reason: refund?.reason ?? null,
  }
}

/** Render the PDF, store it at invoices/<fy>/<number>.pdf and remember the path. */
export async function ensureInvoicePdf(inv: InvoiceRow): Promise<Buffer> {
  const bytes = await renderInvoicePdf(await pdfDataFor(inv))
  const path = documentStoragePath(inv.fy, inv.number)
  await putPrivateBytes(path, bytes, 'application/pdf')
  await serviceDb().from('invoices').update({ pdf_path: path }).eq('id', inv.id)
  inv.pdf_path = path
  return bytes
}

/** The stored PDF bytes (re-rendered if the file is missing). */
export async function getInvoicePdf(inv: InvoiceRow): Promise<Buffer> {
  if (inv.pdf_path) {
    const bytes = await downloadPrivate(inv.pdf_path)
    if (bytes) return bytes
  }
  return ensureInvoicePdf(inv)
}

export function invoiceFileName(inv: Pick<InvoiceRow, 'number'>): string {
  return documentFileName(inv.number)
}

/** Signed, expiring download link that works without a login (patients, emails). */
export function invoiceDownloadUrl(invoiceId: string, ttlSeconds = INVOICE_LINK_TTL): string {
  return `${env.siteUrl}/api/invoices/${invoiceId}?t=${encodeURIComponent(signValue(invoiceId, ttlSeconds))}`
}

export type AppointmentDocument = {
  id: string
  number: string
  kind: 'invoice' | 'credit_note'
  totalPaise: number
  issuedAt: string
  downloadUrl: string
}

export async function listDocumentsForAppointment(appointmentId: string): Promise<AppointmentDocument[]> {
  const { data, error } = await serviceDb()
    .from('invoices')
    .select('id, number, kind, total_paise, issued_at')
    .eq('appointment_id', appointmentId)
    .order('issued_at', { ascending: true })
  if (error) throw new Error(`invoices: ${error.message}`)
  return (data ?? []).map((r) => ({
    id: r.id,
    number: r.number,
    kind: r.kind === 'credit_note' ? 'credit_note' : 'invoice',
    totalPaise: r.total_paise,
    issuedAt: r.issued_at,
    downloadUrl: invoiceDownloadUrl(r.id),
  }))
}
