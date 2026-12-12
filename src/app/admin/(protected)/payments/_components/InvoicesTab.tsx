import Link from 'next/link'
import { Chip, EmptyState, Pagination, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { and, count, desc, eq, gte, lt } from 'drizzle-orm'
import { db, invoices } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { iso } from '@/lib/db/time'
import { formatDate, formatINR } from '@/lib/format'
import { istDayRange, isISODate } from '@/lib/time'
import { resendReceiptAction } from '../actions'
import { FilterBar, MiniField, miniControl, one } from './shared'

const PAGE_SIZE = 30

export type InvoiceFilters = { kind: 'all' | 'invoice' | 'credit_note'; from: string | null; to: string | null; q: string }

export function parseInvoiceFilters(sp: Record<string, string | string[] | undefined>): InvoiceFilters {
  const kind = one(sp.kind)
  const from = one(sp.from)
  const to = one(sp.to)
  return {
    kind: kind === 'invoice' || kind === 'credit_note' ? kind : 'all',
    from: isISODate(from) ? from : null,
    to: isISODate(to) ? to : null,
    q: one(sp.q).trim().slice(0, 40),
  }
}

export function invoiceQuery(f: InvoiceFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams()
  if (f.kind !== 'all') p.set('kind', f.kind)
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  if (f.q) p.set('q', f.q)
  for (const [k, v] of Object.entries(extra)) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Invoices are readable by every role with the payments permission, doctors included. */
export async function queryInvoices(f: InvoiceFilters, range?: { from: number; to: number }) {
  const where = and(
    f.kind !== 'all' ? eq(invoices.kind, f.kind) : undefined,
    f.from ? gte(invoices.issued_at, iso(istDayRange(f.from).start)) : undefined,
    f.to ? lt(invoices.issued_at, iso(istDayRange(f.to).end)) : undefined,
    f.q ? contains(invoices.number, f.q) : undefined,
  )
  const q = db
    .select({
      id: invoices.id,
      number: invoices.number,
      kind: invoices.kind,
      fy: invoices.fy,
      issued_at: invoices.issued_at,
      bill_to: invoices.bill_to,
      place_of_supply: invoices.place_of_supply,
      subtotal_paise: invoices.subtotal_paise,
      cgst_paise: invoices.cgst_paise,
      sgst_paise: invoices.sgst_paise,
      igst_paise: invoices.igst_paise,
      total_paise: invoices.total_paise,
      payment_id: invoices.payment_id,
      refund_id: invoices.refund_id,
      original_invoice_id: invoices.original_invoice_id,
      line_items: invoices.line_items,
    })
    .from(invoices)
    .where(where)
    .orderBy(desc(invoices.issued_at))
  const rows = await (range ? q.limit(range.to - range.from + 1).offset(range.from) : q)
  const [{ n: total }] = await db.select({ n: count() }).from(invoices).where(where)
  return { rows, count: total }
}

export async function InvoicesTab({ filters, page, canEdit }: { filters: InvoiceFilters; page: number; canEdit: boolean }) {
  const { rows, count } = await queryInvoices(filters, { from: (page - 1) * PAGE_SIZE, to: page * PAGE_SIZE - 1 })
  return (
    <>
      <FilterBar>
        <input type="hidden" name="tab" value="invoices" />
        <MiniField label="Type">
          <select name="kind" defaultValue={filters.kind} className={miniControl}>
            <option value="all">All</option>
            <option value="invoice">Invoices</option>
            <option value="credit_note">Credit notes</option>
          </select>
        </MiniField>
        <MiniField label="From (IST)">
          <input type="date" name="from" defaultValue={filters.from ?? ''} className={miniControl} />
        </MiniField>
        <MiniField label="To (IST)">
          <input type="date" name="to" defaultValue={filters.to ?? ''} className={miniControl} />
        </MiniField>
        <MiniField label="Number">
          <input name="q" defaultValue={filters.q} placeholder="KDC/2026-27/0001" className={miniControl} />
        </MiniField>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
          <button className="h-10 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">Apply</button>
          <Link href="/admin/payments?tab=invoices" className="flex h-10 items-center rounded-full px-3 text-sm text-muted hover:text-ink">
            Reset
          </Link>
        </div>
      </FilterBar>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {count} document{count === 1 ? '' : 's'}. Numbering restarts each financial year (April–March).
        </span>
        <a href={`/admin/payments/export/invoices.csv${invoiceQuery(filters)}`} className="font-semibold text-green-800 hover:underline">
          Export invoices.csv
        </a>
      </div>
      {!rows.length ? (
        <EmptyState title="No invoices yet" description="An invoice is issued automatically for every captured payment." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Number</TH>
              <TH>Issued</TH>
              <TH>Bill to</TH>
              <TH className="text-right">Taxable</TH>
              <TH className="text-right">GST</TH>
              <TH className="text-right">Total</TH>
              <TH className="text-right">Actions</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const billTo = r.bill_to as { name?: string; phone?: string } | null
              const tax = r.cgst_paise + r.sgst_paise + r.igst_paise
              return (
                <TR key={r.id}>
                  <TD>
                    <span className="font-mono text-[0.8rem] font-semibold">{r.number}</span>
                    <span className="mt-1 block">
                      {r.kind === 'credit_note' ? <Chip tone="gold">Credit note</Chip> : <Chip tone="green">Invoice</Chip>}
                    </span>
                  </TD>
                  <TD className="whitespace-nowrap text-muted">{formatDate(r.issued_at, 'dateTime')}</TD>
                  <TD>
                    <span className="font-medium">{billTo?.name ?? '—'}</span>
                    {billTo?.phone && <span className="block text-xs text-muted">{billTo.phone}</span>}
                  </TD>
                  <TD className="text-right tabular-nums">{formatINR(r.subtotal_paise)}</TD>
                  <TD className="text-right tabular-nums">{tax ? formatINR(tax) : <span className="text-muted">exempt</span>}</TD>
                  <TD className="text-right font-semibold tabular-nums">
                    {r.kind === 'credit_note' ? '−' : ''}
                    {formatINR(r.total_paise)}
                  </TD>
                  <TD className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <a href={`/api/invoices/${r.id}`} target="_blank" rel="noopener" className="rounded-full border border-line-strong bg-white px-3 py-1 text-xs font-semibold hover:border-green-700">
                        PDF
                      </a>
                      {r.payment_id && (
                        <Link href={`/admin/payments/${r.payment_id}`} className="rounded-full border border-line-strong bg-white px-3 py-1 text-xs font-semibold hover:border-green-700">
                          Payment
                        </Link>
                      )}
                      {canEdit && r.kind === 'invoice' && r.payment_id && (
                        <form action={resendReceiptAction}>
                          <input type="hidden" name="id" value={r.payment_id} />
                          <input type="hidden" name="return" value="invoices" />
                          <SubmitButton variant="light" pendingLabel="Sending…" className="h-[26px] px-3 text-xs">
                            Resend
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count} hrefFor={(p) => `/admin/payments${invoiceQuery(filters, { tab: 'invoices', page: String(p) })}`} />
    </>
  )
}
