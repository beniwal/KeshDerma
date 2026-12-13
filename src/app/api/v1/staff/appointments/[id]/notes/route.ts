import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { appointmentNotesRequest, type MessageResponse } from '@/lib/api/v1/contract/staff'
import { isAppointmentVisible, saveAppointmentNotes } from '@/lib/booking/staff-ops'

/** Internal notes, visible to staff only. */
export const PUT = withApi<{ id: string }>({ auth: 'staff', permission: 'appointments' }, async ({ staff, params, body }) => {
  const input = parse(appointmentNotesRequest, body)
  if (!(await isAppointmentVisible(staff, params.id))) throw new ApiError(404, 'not_found', 'Appointment not found.')
  await saveAppointmentNotes(staff, params.id, input.internal_notes)
  const response: MessageResponse = { message: 'Notes saved.' }
  return ok(response)
})
