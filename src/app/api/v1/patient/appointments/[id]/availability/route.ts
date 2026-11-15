import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse, queryOf } from '@/lib/api/v1/http'
import { availabilityView } from '@/lib/api/v1/staff-views'
import { publicAvailabilityQuery } from '@/lib/api/v1/contract/patient'
import { findPatientAppointment, patientRescheduleAvailability } from '@/lib/booking/patient'
import { tx } from '@/lib/i18n-text'

/** Free times to move this appointment to. */
export const GET = withApi<{ id: string }>({ auth: 'patient' }, async ({ patient, params, req }) => {
  const q = parse(publicAvailabilityQuery, queryOf(req))
  const ctx = await findPatientAppointment(patient.id, params.id)
  if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const days = await patientRescheduleAvailability(ctx, q.from ?? null, q.days)
  return ok(availabilityView({ ...ctx.service, name: tx(ctx.service.name, patient.locale) }, days))
})
