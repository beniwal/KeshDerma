import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { appointmentOpRequest, type MessageResponse } from '@/lib/api/v1/contract/staff'
import { isAppointmentVisible, runAppointmentOp } from '@/lib/booking/staff-ops'

/** Confirm, mark arrived / completed / no-show, or resend the confirmation. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'appointments' }, async ({ staff, params, body }) => {
  const input = parse(appointmentOpRequest, body)
  if (!(await isAppointmentVisible(staff, params.id))) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const result = await runAppointmentOp(staff, params.id, input.op, { requestFeedback: input.request_feedback })
  if (!result.ok) throw new ApiError(409, 'conflict', result.error)
  const response: MessageResponse = { message: result.message }
  return ok(response)
})
