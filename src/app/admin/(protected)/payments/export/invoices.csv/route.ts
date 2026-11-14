import type { NextRequest } from 'next/server'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { csvResponse, toCsv } from '@/lib/payments/admin'
import { paiseToDecimal } from '@/lib/payments/math'
import { istToday, utcToIstParts } from '@/lib/time'
import { parseInvoiceFilters, queryInvoices } from '../../_components/InvoicesTab'

type Line = { sac?: string; gstRate?: number; description?: string }

/** invoices.csv for the accountant: one row per invoice / credit note, GST heads split out. */
export async function GET(request: NextRequest) {
  const user = await requireRole('payments')
  const filters = parseInvoiceFilters(Object.fromEntries(request.nextUrl.searchParams))
  const rows: Awaited<ReturnType<typeof queryInvoices>>['rows'] = []
  for (let page = 0; page < 50; page++) {
    const { rows: batch } = await queryInvoices(filters, { from: page * 1000, to: page * 1000 + 999 })
    rows.push(...batch)
    if (batch.length < 1000) break
  }
  const sign = (kind: string, v: number) => paiseToDecimal(kind === 'credit_note' ? -v : v)
  const out: (string | number | null)[][] = [
    ['number', 'type', 'issued_date_ist', 'financial_year', 'against_invoice', 'bill_to_name', 'bill_to_phone', 'place_of_supply', 'sac', 'gst_rate', 'taxable_inr', 'cgst_inr', 'sgst_inr', 'igst_inr', 'total_inr', 'description', 'invoice_id', 'payment_id'],
  ]
  const numberById = new Map(rows.map((r) => [r.id, r.number]))
  for (const r of rows) {
    const billTo = r.bill_to as { name?: string; phone?: string } | null
    const line = ((r.line_items as unknown as Line[]) ?? [])[0] ?? {}
    out.push([
      r.number,
      r.kind === 'credit_note' ? 'credit note' : 'invoice',
      utcToIstParts(new Date(r.issued_at)).date,
      r.fy,
      r.original_invoice_id ? (numberById.get(r.original_invoice_id) ?? r.original_invoice_id) : '',
      billTo?.name ?? '',
      billTo?.phone ?? '',
      r.place_of_supply,
      line.sac ?? '',
      line.gstRate ?? 0,
      sign(r.kind, r.subtotal_paise),
      sign(r.kind, r.cgst_paise),
      sign(r.kind, r.sgst_paise),
      sign(r.kind, r.igst_paise),
      sign(r.kind, r.total_paise),
      line.description ?? '',
      r.id,
      r.payment_id,
    ])
  }
  await audit(user, 'invoices.export', 'invoice', null, { after: { rows: out.length - 1, filters } })
  return csvResponse(`invoices-${filters.from ?? 'all'}-${filters.to ?? istToday()}.csv`, toCsv(out))
}
