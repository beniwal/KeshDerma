import Link from 'next/link'
import { EmptyState, Pagination, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { formatDate, formatINR, formatPhone } from '@/lib/format'
import { filtersQuery, listPayments, METHODS, PAYMENT_STATUSES, PROVIDERS, type PaymentFilters } from '@/lib/payments/admin'
import { isMockId } from '@/lib/razorpay/config'
import { DevChip, FilterBar, METHOD_LABELS, MethodCell, MiniField, miniControl, Money, PaymentStatus } from './shared'

const PAGE_SIZE = 30

export async function PaymentsTab({ filters, page }: { filters: PaymentFilters; page: number }) {
  const { rows, count } = await listPayments(filters, page, PAGE_SIZE)
  const pageTotal = rows.filter((r) => ['captured', 'partially_refunded', 'refunded'].includes(r.status)).reduce((a, r) => a + r.amount_paise, 0)
  return (
    <>
      <FilterBar>
        <input type="hidden" name="tab" value="payments" />
        <MiniField label="Status">
          <select name="status" defaultValue={filters.status} className={miniControl}>
            <option value="all">All</option>
            <option value="paid">Paid (incl. refunded)</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </MiniField>
        <MiniField label="Method">
          <select name="method" defaultValue={filters.method} className={miniControl}>
            <option value="all">All</option>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </MiniField>
        <MiniField label="Provider">
          <select name="provider" defaultValue={filters.provider} className={miniControl}>
            <option value="all">All</option>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p === 'razorpay' ? 'Razorpay' : p === 'cash' ? 'Cash (desk)' : 'Manual (desk)'}
              </option>
            ))}
          </select>
        </MiniField>
        <MiniField label="From (IST)">
          <input type="date" name="from" defaultValue={filters.from ?? ''} className={miniControl} />
        </MiniField>
        <MiniField label="To (IST)">
          <input type="date" name="to" defaultValue={filters.to ?? ''} className={miniControl} />
        </MiniField>
        <MiniField label="Search">
          <input name="q" defaultValue={filters.q} placeholder="Ref, phone, pay_…" className={miniControl} />
        </MiniField>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-3 lg:col-span-1">
          <button className="h-10 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">Apply</button>
          <Link href="/admin/payments" className="flex h-10 items-center rounded-full px-3 text-sm text-muted hover:text-ink">
            Reset
          </Link>
        </div>
      </FilterBar>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {count} payment{count === 1 ? '' : 's'} · collected on this page {formatINR(pageTotal)}
        </span>
        <a href={`/admin/payments/export/payments.csv${filtersQuery(filters)}`} className="font-semibold text-green-800 hover:underline">
          Export payments.csv
        </a>
      </div>

      {!rows.length ? (
        <EmptyState title="No payments match" description="Online payments, payment links and desk payments appear here." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Created</TH>
              <TH>Patient</TH>
              <TH>For</TH>
              <TH>Amount</TH>
              <TH>Method</TH>
              <TH>Status</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const patient = r.patients as unknown as { name: string; phone: string } | null
              const appt = r.appointments as unknown as { ref: string; start_at: string } | null
              return (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap text-muted">
                    <Link href={`/admin/payments/${r.id}`} className="font-medium text-green-900 hover:underline">
                      {formatDate(r.created_at, 'dateTime')}
                    </Link>
                    {r.paid_at && <span className="block text-xs">paid {formatDate(r.paid_at, 'dateTime')}</span>}
                  </TD>
                  <TD>
                    <span className="font-semibold text-ink">{patient?.name ?? '—'}</span>
                    {patient && <span className="block text-xs text-muted">{formatPhone(patient.phone)}</span>}
                  </TD>
                  <TD>
                    <span className="line-clamp-2 max-w-[16rem]">{r.purpose}</span>
                    {appt && <span className="block font-mono text-xs text-muted">{appt.ref}</span>}
                    {r.razorpay_payment_link_id && <span className="block text-xs text-muted">Payment link</span>}
                  </TD>
                  <TD>
                    <Money paise={r.amount_paise} refunded={r.refunded_paise} />
                  </TD>
                  <TD>
                    <MethodCell method={r.method} provider={r.provider} />
                  </TD>
                  <TD>
                    <div className="flex flex-wrap items-center gap-1">
                      <PaymentStatus status={r.status} link={!!r.razorpay_payment_link_id} />
                      {(isMockId(r.razorpay_order_id) || isMockId(r.razorpay_payment_link_id)) && <DevChip />}
                    </div>
                    {r.status === 'failed' && r.failure_reason && <span className="mt-1 block max-w-[14rem] text-xs text-danger">{r.failure_reason}</span>}
                    {r.attempts > 0 && <span className="block text-xs text-muted">{r.attempts} failed attempt{r.attempts === 1 ? '' : 's'}</span>}
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count} hrefFor={(p) => `/admin/payments${filtersQuery(filters, { page: String(p) })}`} />
    </>
  )
}
