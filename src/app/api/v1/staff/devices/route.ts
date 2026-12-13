import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import type { StaffDevicesResponse } from '@/lib/api/v1/contract/auth'
import { listStaffDevices } from '@/lib/auth/app-sessions'

/** The phones signed in to the admin app as this staff member. */
export const GET = withApi({ auth: 'staff' }, async ({ staff, session }) => {
  const response: StaffDevicesResponse = {
    devices: (await listStaffDevices(staff.id)).map((d) => ({
      id: d.id,
      device_name: d.device_name,
      platform: d.platform,
      app_version: d.app_version,
      created_at: d.created_at,
      last_used_at: d.last_used_at,
      current: d.id === session.id,
    })),
  }
  return ok(response)
})
