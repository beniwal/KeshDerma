import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { findPatientAppointment, switchHeldToClinic } from '@/lib/booking/patient'
import { patientActor } from '@/lib/audit'

/** Keeps the reserved time and pays at the clinic instead (where the service allows it). */
export const POST = withApi<{ id: string }>({ auth: 'patient' }, async ({ patient, params }) => {
  const ctx = await findPatientAppointment(patient.id, params.id)
  if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
  if (!(await switchHeldToClinic(ctx, { actor: patientActor(patient.id) }))) {
    throw new ApiError(409, 'too_late', 'This booking can’t be switched to paying at the clinic. It may have expired.')
  }
  return ok({ status: 'confirmed' as const })
})
