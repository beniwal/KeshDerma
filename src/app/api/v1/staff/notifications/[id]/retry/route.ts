import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import type { MessageResponse } from '@/lib/api/v1/contract/staff'
import { canRetryNotifications, retryAsStaff } from '@/lib/notify/admin'

/** Re-sends a failed WhatsApp message. Not for doctors. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'notifications' }, async ({ staff, params }) => {
  if (!canRetryNotifications(staff)) throw new ApiError(403, 'forbidden', 'Ask the front desk to resend messages.')
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw new ApiError(404, 'not_found', 'Message not found.')
  const sent = await retryAsStaff(staff, params.id)
  if (!sent) throw new ApiError(422, 'unprocessable', 'Could not resend. Check the error and the WhatsApp settings.')
  const response: MessageResponse = { message: 'Sent again.' }
  return ok(response)
})
