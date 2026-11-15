import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { dashboardView } from '@/lib/api/v1/staff-views'
import { getDashboard } from '@/lib/admin/dashboard'

/** The home screen: today's appointments, money, counts and what needs attention. */
export const GET = withApi({ auth: 'staff', permission: 'dashboard' }, async ({ staff }) => ok(dashboardView(await getDashboard(staff))))
