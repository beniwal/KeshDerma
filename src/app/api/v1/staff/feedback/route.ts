import { withApi } from '@/lib/api/v1/handler'
import { okPage, parse, queryOf } from '@/lib/api/v1/http'
import { feedbackItem } from '@/lib/api/v1/staff-views'
import { feedbackQuery, type FeedbackMeta } from '@/lib/api/v1/contract/staff'
import { listTestimonials, testimonialCounts } from '@/lib/feedback/moderation'

/** The feedback queue by status. */
export const GET = withApi({ auth: 'staff', permission: 'feedback' }, async ({ req }) => {
  const q = parse(feedbackQuery, queryOf(req))
  const counts = await testimonialCounts()
  const rows = await listTestimonials(q.status, q.page, q.page_size)
  const meta: FeedbackMeta = { page: q.page, page_size: q.page_size, total: counts[q.status], counts }
  return okPage(rows.map(feedbackItem), meta)
})
