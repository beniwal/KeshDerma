import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { patientRescheduleRequest, type PatientRescheduleResponse } from '@/lib/api/v1/contract/patient'
import { findPatientAppointment } from '@/lib/booking/patient'
import { canPatientReschedule } from '@/lib/booking/policy'
import { rescheduleAppointment } from '@/lib/booking/lifecycle'
import { getBookingSettingsFresh } from '@/lib/settings'

/** Moves the appointment, up to the reschedule cutoff. The answer is the new appointment's id. */
export const POST = withApi<{ id: string }>({ auth: 'patient' }, async ({ patient, params, body }) => {
  const input = parse(patientRescheduleRequest, body)
  const ctx = await findPatientAppointment(patient.id, params.id)
  if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const settings = await getBookingSettingsFresh()
  if (!canPatientReschedule(ctx.appt, new Date(), settings)) {
    throw new ApiError(409, 'too_late', `Online changes close ${settings.rescheduleCutoffHours} hours before the appointment. Please call the clinic.`)
  }
  const res = await rescheduleAppointment(ctx.appt.id, input.start)
  if (!res.ok) {
    if (res.error === 'slot_taken') throw new ApiError(409, 'slot_taken', 'That time was just taken. Please pick another.', { start: 'Taken' })
    throw new ApiError(409, 'too_late', 'This appointment can no longer be moved.')
  }
  const response: PatientRescheduleResponse = { appointment_id: res.appointment.id }
  return ok(response)
})
