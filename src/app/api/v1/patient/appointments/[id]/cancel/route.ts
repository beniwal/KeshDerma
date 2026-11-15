import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { patientCancelRequest, type PatientCancelResponse } from '@/lib/api/v1/contract/patient'
import { findPatientAppointment } from '@/lib/booking/patient'
import { canPatientCancel } from '@/lib/booking/policy'
import { cancelAppointment } from '@/lib/booking/lifecycle'
import { getBookingSettingsFresh } from '@/lib/settings'

/** Cancels with the policy refund, up to the cancellation cutoff (as on the website's manage link). */
export const POST = withApi<{ id: string }>({ auth: 'patient' }, async ({ patient, params, body }) => {
  const input = parse(patientCancelRequest, body)
  const ctx = await findPatientAppointment(patient.id, params.id)
  if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const settings = await getBookingSettingsFresh()
  if (!canPatientCancel(ctx.appt, new Date(), settings)) {
    throw new ApiError(409, 'too_late', `Online cancellation closes ${settings.cancelCutoffHours} hours before the appointment. Please call the clinic.`)
  }
  // No actor: patient changes follow the patient rules (an actor means staff).
  const res = await cancelAppointment(ctx.appt.id, 'patient', input.reason || 'Cancelled by patient in the app')
  if (!res.ok) throw new ApiError(409, 'too_late', 'This appointment can no longer be cancelled.')
  const response: PatientCancelResponse = { refunded_paise: res.refundedPaise, refund_percent: res.percent }
  return ok(response)
})
