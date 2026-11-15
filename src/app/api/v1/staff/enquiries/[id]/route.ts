import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { enquiryDetailView } from '@/lib/api/v1/staff-views'
import { enquiryUpdateRequest } from '@/lib/api/v1/contract/staff'
import { getEnquiryDetail, updateEnquiry } from '@/lib/enquiries/admin'
import { can } from '@/lib/auth/staff-core'

export const GET = withApi<{ id: string }>({ auth: 'staff', permission: 'enquiries' }, async ({ staff, params }) => {
  const detail = await getEnquiryDetail(staff, params.id)
  if (!detail) throw new ApiError(404, 'not_found', 'Enquiry not found.')
  return ok(enquiryDetailView(detail, can(staff, 'enquiriesEdit')))
})

/** Status, assignee and notes; send only what changes. */
export const PATCH = withApi<{ id: string }>({ auth: 'staff', permission: 'enquiriesEdit' }, async ({ staff, params, body }) => {
  const input = parse(enquiryUpdateRequest, body)
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw new ApiError(404, 'not_found', 'Enquiry not found.')
  const result = await updateEnquiry(staff, params.id, input)
  if (result === 'not_found') throw new ApiError(404, 'not_found', 'Enquiry not found.')
  if (result === 'bad_assignee') throw new ApiError(400, 'validation_failed', 'Choose an active staff member.', { assigned_to: 'Not an active staff member.' })
  return ok(enquiryDetailView((await getEnquiryDetail(staff, params.id))!, true))
})
