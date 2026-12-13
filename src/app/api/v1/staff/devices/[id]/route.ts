import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { getAppSession, revokeAppSession } from '@/lib/auth/app-sessions'
import { can } from '@/lib/auth/staff-core'
import { audit } from '@/lib/audit'

/** Signs out one of your phones. The owner may sign out anyone's. */
export const DELETE = withApi<{ id: string }>({ auth: 'staff' }, async ({ staff, params }) => {
  const target = /^[0-9a-f-]{36}$/i.test(params.id) ? await getAppSession(params.id) : undefined
  const own = target?.user_id === staff.id
  // Someone else's session looks the same as a missing one, unless you are the owner.
  if (!target || target.subject_type !== 'staff' || (!own && !can(staff, 'settings'))) throw new ApiError(404, 'not_found', 'Device not found.')
  if (await revokeAppSession(target.id, own ? 'signed_out_device' : 'revoked_by_owner')) {
    await audit(staff, 'staff.app_session_revoke', 'staff', target.user_id, { after: { session_id: target.id, via: 'app' } })
  }
  return ok({ revoked: true })
})
