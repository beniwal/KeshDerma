import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { appointmentDetailView } from '@/lib/api/v1/staff-views'
import { getAppointmentDetail } from '@/lib/booking/staff-ops'

/** One appointment with history, payments, messages and which actions apply now. */
export const GET = withApi<{ id: string }>({ auth: 'staff', permission: 'appointments' }, async ({ staff, params }) => {
  const detail = await getAppointmentDetail(staff, params.id)
  if (!detail) throw new ApiError(404, 'not_found', 'Appointment not found.')
  return ok(appointmentDetailView(detail, staff))
})
