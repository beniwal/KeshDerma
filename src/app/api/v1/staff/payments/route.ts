import { withApi } from '@/lib/api/v1/handler'
import { okPage, parse, queryOf } from '@/lib/api/v1/http'
import { paymentSummary } from '@/lib/api/v1/staff-views'
import { paymentsQuery } from '@/lib/api/v1/contract/staff'
import { listPayments } from '@/lib/payments/admin'

/** Payments and payment links, newest first, with the same filters as the admin panel. */
export const GET = withApi({ auth: 'staff', permission: 'payments' }, async ({ req, staff }) => {
  const q = parse(paymentsQuery, queryOf(req))
  const { rows, count } = await listPayments(
    staff,
    { status: q.status, method: q.method, provider: q.provider, from: q.from ?? null, to: q.to ?? null, q: q.q, links: q.links },
    q.page,
    q.page_size,
  )
  return okPage(rows.map(paymentSummary), { page: q.page, page_size: q.page_size, total: count })
})
