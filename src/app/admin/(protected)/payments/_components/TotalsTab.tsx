import { Stat, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { formatINR, formatISODate } from '@/lib/format'
import { dailyTotals, defaultRange, METHODS } from '@/lib/payments/admin'
import type { StaffUser } from '@/lib/auth/staff'
import { addDays, isISODate } from '@/lib/time'
import { FilterBar, METHOD_LABELS, MiniField, miniControl, one } from './shared'

const MAX_DAYS = 93

export async function TotalsTab({ user, sp }: { user: StaffUser; sp: Record<string, string | string[] | undefined> }) {
  const def = defaultRange(14)
  let from = isISODate(one(sp.from)) ? one(sp.from) : def.from
  const to = isISODate(one(sp.to)) ? one(sp.to) : def.to
  if (from > to) from = to
  if (addDays(from, MAX_DAYS) < to) from = addDays(to, -MAX_DAYS)
  const days = await dailyTotals(user, from, to)
  const sum = days.reduce(
    (a, d) => {
      a.count += d.count
      a.gross += d.grossPaise
      a.refunds += d.refundsPaise
      for (const m of METHODS) a.byMethod[m] += d.byMethod[m]
      return a
    },
    { count: 0, gross: 0, refunds: 0, byMethod: { upi: 0, card: 0, netbanking: 0, wallet: 0, cash: 0, other: 0 } as Record<(typeof METHODS)[number], number> },
  )
  return (
    <>
      <FilterBar>
        <input type="hidden" name="tab" value="totals" />
        <MiniField label="From (IST)">
          <input type="date" name="from" defaultValue={from} className={miniControl} />
        </MiniField>
        <MiniField label="To (IST)">
          <input type="date" name="to" defaultValue={to} className={miniControl} />
        </MiniField>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
          <button className="h-10 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">Apply</button>
        </div>
      </FilterBar>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Payments" value={sum.count} hint={`${formatISODate(from, 'dayMonth')} – ${formatISODate(to, 'dayMonth')}`} />
        <Stat label="Gross collected" value={formatINR(sum.gross)} tone="green" />
        <Stat label="Refunds" value={formatINR(sum.refunds)} tone={sum.refunds ? 'danger' : 'neutral'} />
        <Stat label="Net" value={formatINR(sum.gross - sum.refunds)} tone="green" />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>By day of payment in India time. Refunds count on the day they were issued.</span>
        <span className="flex gap-4">
          <a href={`/admin/payments/export/payments.csv?status=paid&from=${from}&to=${to}`} className="font-semibold text-green-800 hover:underline">
            payments.csv
          </a>
          <a href={`/admin/payments/export/invoices.csv?from=${from}&to=${to}`} className="font-semibold text-green-800 hover:underline">
            invoices.csv
          </a>
        </span>
      </div>

      <Table>
        <THead>
          <tr>
            <TH>Date</TH>
            <TH className="text-right">Count</TH>
            <TH className="text-right">Gross</TH>
            <TH className="text-right">Refunds</TH>
            <TH className="text-right">Net</TH>
            {METHODS.map((m) => (
              <TH key={m} className="text-right">
                {METHOD_LABELS[m]}
              </TH>
            ))}
          </tr>
        </THead>
        <tbody data-testid="daily-totals">
          {days.map((d) => (
            <TR key={d.date} className={d.count || d.refundsPaise ? '' : 'text-muted'}>
              <TD className="whitespace-nowrap">{formatISODate(d.date, 'weekdayDate')}</TD>
              <TD className="text-right tabular-nums">{d.count}</TD>
              <TD className="text-right tabular-nums">{formatINR(d.grossPaise)}</TD>
              <TD className="text-right tabular-nums">{d.refundsPaise ? `−${formatINR(d.refundsPaise)}` : '—'}</TD>
              <TD className="text-right font-semibold tabular-nums">{formatINR(d.netPaise)}</TD>
              {METHODS.map((m) => (
                <TD key={m} className="text-right tabular-nums">
                  {d.byMethod[m] ? formatINR(d.byMethod[m]) : '—'}
                </TD>
              ))}
            </TR>
          ))}
          <TR className="bg-cream/60 font-semibold">
            <TD>Total</TD>
            <TD className="text-right tabular-nums">{sum.count}</TD>
            <TD className="text-right tabular-nums">{formatINR(sum.gross)}</TD>
            <TD className="text-right tabular-nums">{sum.refunds ? `−${formatINR(sum.refunds)}` : '—'}</TD>
            <TD className="text-right tabular-nums">{formatINR(sum.gross - sum.refunds)}</TD>
            {METHODS.map((m) => (
              <TD key={m} className="text-right tabular-nums">
                {sum.byMethod[m] ? formatINR(sum.byMethod[m]) : '—'}
              </TD>
            ))}
          </TR>
        </tbody>
      </Table>
    </>
  )
}
