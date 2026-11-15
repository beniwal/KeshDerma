import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { staffProfile } from '@/lib/api/v1/auth'
import type { StaffMeResponse } from '@/lib/api/v1/contract/auth'
import { PERMISSIONS, can, type Permission } from '@/lib/auth/staff-core'

/** The signed-in staff member and what their role may open. */
export const GET = withApi({ auth: 'staff' }, async ({ staff, session }) => {
  const permissions = Object.fromEntries((Object.keys(PERMISSIONS) as Permission[]).map((p) => [p, can(staff, p)]))
  const response: StaffMeResponse = {
    user: staffProfile(staff),
    permissions,
    session: { id: session.id, created_at: session.created_at, expires_at: session.expires_at, push_enabled: session.push_enabled, push_prefs: session.push_prefs },
  }
  return ok(response)
})
