import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { patientAppointmentSummary, payUrl } from '@/lib/api/v1/patient-views'
import { patientBookRequest, type PatientAppointmentSummary, type PatientBookResponse } from '@/lib/api/v1/contract/patient'
import { listPatientAppointments } from '@/lib/booking/patient'
import { bookSlot } from '@/lib/booking/create'
import { getActiveDoctor, getBookableService } from '@/lib/booking/data'
import { allowedPaymentModes } from '@/lib/booking/policy'
import { rateLimit } from '@/lib/security/guard'

/** The patient's appointments, newest first. */
export const GET = withApi({ auth: 'patient' }, async ({ patient }) =>
  ok<PatientAppointmentSummary[]>((await listPatientAppointments(patient.id)).map((a) => patientAppointmentSummary(a, patient.locale))),
)

/** Books for the signed-in patient. Online payment holds the slot until it is paid (pay_url). */
export const POST = withApi({ auth: 'patient', idempotent: true }, async ({ patient, body }) => {
  const input = parse(patientBookRequest, body)
  if (!(await rateLimit('patient-booking', patient.id, 6, 600))) throw new ApiError(429, 'rate_limited', 'Too many bookings in a short time. Please wait a few minutes.', undefined, { 'Retry-After': '600' })
  const [service, doctor] = await Promise.all([getBookableService(input.service), getActiveDoctor()])
  if (!service || !doctor) throw new ApiError(404, 'not_found', 'This service is not available for online booking.')
  if (!allowedPaymentModes(service, input.mode).includes(input.payment)) {
    throw new ApiError(400, 'validation_failed', 'Choose how to pay.', { payment: 'Not available for this consultation.' })
  }
  const result = await bookSlot({
    service,
    doctor,
    startISO: input.start,
    mode: input.mode,
    name: patient.name,
    phone: patient.phone,
    email: patient.email,
    concern: input.concern || null,
    paymentMode: input.payment,
    source: 'online',
    locale: patient.locale,
    consent: true,
  })
  if (!result.ok) {
    if (result.error === 'slot_taken') throw new ApiError(409, 'slot_taken', 'That time was just taken. Please pick another.', { start: 'Taken' })
    if (result.error === 'failed') throw new ApiError(500, 'internal_error', 'Could not book. Please try again.')
    throw new ApiError(422, 'unprocessable', 'This consultation can’t be booked that way. Please choose again.')
  }
  const a = result.appointment
  const response: PatientBookResponse = {
    appointment_id: a.id,
    status: a.status,
    hold_expires_at: a.hold_expires_at,
    pay_url: a.status === 'held' ? payUrl(patient.locale, a.ref) : null,
  }
  return ok(response, 201)
})
