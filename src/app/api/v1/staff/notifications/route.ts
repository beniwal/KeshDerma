import { withApi } from '@/lib/api/v1/handler'
import { okPage, parse, queryOf } from '@/lib/api/v1/http'
import { notificationItem } from '@/lib/api/v1/staff-views'
import { notificationsQuery, type NotificationsMeta } from '@/lib/api/v1/contract/staff'
import { canRetryNotifications, listNotifications } from '@/lib/notify/admin'

/** Every message the system sent, newest first. */
export const GET = withApi({ auth: 'staff', permission: 'notifications' }, async ({ req, staff }) => {
  const q = parse(notificationsQuery, queryOf(req))
  const { rows, count, failedThisWeek } = await listNotifications(
    { channel: q.channel ?? null, status: q.status ?? null, template: q.template ?? null, q: q.q },
    q.page,
    q.page_size,
  )
  const meta: NotificationsMeta = { page: q.page, page_size: q.page_size, total: count, failed_this_week: failedThisWeek, can_retry: canRetryNotifications(staff) }
  return okPage(rows.map(notificationItem), meta)
})
