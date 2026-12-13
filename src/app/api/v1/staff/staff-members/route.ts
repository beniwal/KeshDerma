import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import type { StaffMember } from '@/lib/api/v1/contract/staff'
import { assignableStaff } from '@/lib/enquiries/admin'

/** Active staff, for assigning enquiries. */
export const GET = withApi({ auth: 'staff', permission: 'enquiriesEdit' }, async () => {
  const items: StaffMember[] = (await assignableStaff()).map((s) => ({ id: s.user_id, full_name: s.full_name }))
  return ok(items)
})
