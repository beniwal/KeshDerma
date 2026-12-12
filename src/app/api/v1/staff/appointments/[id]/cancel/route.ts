import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { cancelAppointmentRequest, type CancelAppointmentResponse } from '@/lib/api/v1/contract/staff'
import { cancelAsStaff, isAppointmentVisible } from '@/lib/booking/staff-ops'

/** Cancels with the policy refund (the owner may set the percentage) and optionally tells the patient. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'appointments' }, async ({ staff, params, body }) => {
  const input = parse(cancelAppointmentRequest, body)
  if (!(await isAppointmentVisible(staff, params.id))) throw new ApiError(404, 'not_found', 'Appointment not found.')
  if (input.refund_percent !== undefined && staff.role !== 'owner') throw new ApiError(403, 'forbidden', 'Only the owner can change the refund.')
  const result = await cancelAsStaff(staff, params.id, { reason: input.reason, refundPercent: input.refund_percent, notify: input.notify })
  if (!result.ok) throw new ApiError(result.code === 'not_found' ? 404 : 409, result.code === 'not_found' ? 'not_found' : 'conflict', result.error)
  const response: CancelAppointmentResponse = {
    message: result.message,
    refunded_paise: result.refundedPaise,
    refund_percent: result.refundPercent,
    refund_failed: result.refundFailed,
  }
  return ok(response)
})
