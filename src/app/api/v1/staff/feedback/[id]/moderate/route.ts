import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { invalidateTags } from '@/lib/api/v1/cache'
import { moderateRequest, type MessageResponse } from '@/lib/api/v1/contract/staff'
import { moderateTestimonial } from '@/lib/feedback/moderation'
import { TAGS } from '@/lib/cache-tags'

/** Approve, reject, back to pending, feature on the home page, or delete. Changes the public site. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'feedback' }, async ({ staff, params, body }) => {
  const input = parse(moderateRequest, body)
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw new ApiError(404, 'not_found', 'This testimonial no longer exists.')
  const result = await moderateTestimonial(staff, params.id, input.op)
  if (!result.ok) throw new ApiError(result.code === 'not_found' ? 404 : 409, result.code === 'not_found' ? 'not_found' : 'conflict', result.error)
  invalidateTags(TAGS.testimonials)
  const response: MessageResponse = { message: result.message }
  return ok(response)
})
