import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { rescheduleAppointmentRequest, type RescheduleAppointmentResponse } from '@/lib/api/v1/contract/staff'
import { isAppointmentVisible, rescheduleAsStaff } from '@/lib/booking/staff-ops'

/** Moves the appointment. The answer is the new appointment's id (the old one is kept as cancelled). */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'appointments' }, async ({ staff, params, body }) => {
  const input = parse(rescheduleAppointmentRequest, body)
  if (!(await isAppointmentVisible(staff, params.id))) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const result = await rescheduleAsStaff(staff, params.id, input.start, input.notify)
  if (!result.ok) {
    if (result.code === 'not_found') throw new ApiError(404, 'not_found', result.error)
    throw new ApiError(409, result.code === 'slot_taken' ? 'slot_taken' : 'conflict', result.error)
  }
  const response: RescheduleAppointmentResponse = { appointment_id: result.appointmentId }
  return ok(response)
})
