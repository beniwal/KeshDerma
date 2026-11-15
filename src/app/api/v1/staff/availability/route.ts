import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse, queryOf } from '@/lib/api/v1/http'
import { availabilityView } from '@/lib/api/v1/staff-views'
import { availabilityQuery } from '@/lib/api/v1/contract/staff'
import { findVisibleAppointment, staffAvailabilityForReschedule, staffAvailabilityForService } from '@/lib/booking/staff-ops'

/** Free times under staff rules: for a service (walk-in) or to move an appointment. */
export const GET = withApi({ auth: 'staff', permission: 'appointments' }, async ({ req, staff }) => {
  const q = parse(availabilityQuery, queryOf(req))
  if (q.appointment) {
    const ctx = await findVisibleAppointment(staff, q.appointment)
    if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
    return ok(availabilityView(ctx.service, await staffAvailabilityForReschedule(ctx, q.from ?? null, q.days)))
  }
  const result = await staffAvailabilityForService(q.service!, q.from ?? null, q.days)
  if (!result) throw new ApiError(404, 'not_found', 'That service is not available.')
  return ok(availabilityView(result.service, result.days))
})
