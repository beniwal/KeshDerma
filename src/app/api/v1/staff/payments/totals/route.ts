import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse, queryOf } from '@/lib/api/v1/http'
import { paymentTotalsQuery, type PaymentTotalsResponse } from '@/lib/api/v1/contract/staff'
import { dailyTotals, defaultRange } from '@/lib/payments/admin'
import { addDays } from '@/lib/time'

const MAX_DAYS = 93

/** Takings per IST day (gross, refunds, net, by method). Defaults to the last 14 days. */
export const GET = withApi({ auth: 'staff', permission: 'payments' }, async ({ req, staff }) => {
  const q = parse(paymentTotalsQuery, queryOf(req))
  const def = defaultRange(14)
  const from = q.from ?? def.from
  const to = q.to ?? def.to
  if (from > to || addDays(from, MAX_DAYS) < to) throw new ApiError(400, 'validation_failed', `Pick a range of at most ${MAX_DAYS} days.`, { to: 'Check the range.' })
  const days = await dailyTotals(staff, from, to)
  const response: PaymentTotalsResponse = {
    from,
    to,
    days: days.map((d) => ({ date: d.date, count: d.count, gross_paise: d.grossPaise, refunds_paise: d.refundsPaise, net_paise: d.netPaise, by_method: d.byMethod })),
  }
  return ok(response)
})
