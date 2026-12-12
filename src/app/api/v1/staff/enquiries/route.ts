import { withApi } from '@/lib/api/v1/handler'
import { okPage, parse, queryOf } from '@/lib/api/v1/http'
import { enquirySummary } from '@/lib/api/v1/staff-views'
import { enquiriesQuery, type EnquiriesMeta } from '@/lib/api/v1/contract/staff'
import { enquiryCounts, listEnquiries } from '@/lib/enquiries/admin'

/** Call-back requests and website messages, by status. */
export const GET = withApi({ auth: 'staff', permission: 'enquiries' }, async ({ req }) => {
  const q = parse(enquiriesQuery, queryOf(req))
  const { rows, count } = await listEnquiries({ status: q.status, q: q.q, page: q.page, pageSize: q.page_size })
  const meta: EnquiriesMeta = { page: q.page, page_size: q.page_size, total: count, counts: await enquiryCounts() }
  return okPage(rows.map(enquirySummary), meta)
})
