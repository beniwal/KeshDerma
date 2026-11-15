import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { patientAppointmentDetail } from '@/lib/api/v1/patient-views'
import { findPatientAppointment } from '@/lib/booking/patient'
import { paidPaiseFor } from '@/lib/booking/notices'
import { listDocumentsForAppointment } from '@/lib/invoices'
import { getBookingSettingsFresh } from '@/lib/settings'

/** One of the patient's appointments: what they can do now, receipts and the calendar file. */
export const GET = withApi<{ id: string }>({ auth: 'patient' }, async ({ patient, params }) => {
  const ctx = await findPatientAppointment(patient.id, params.id)
  if (!ctx) throw new ApiError(404, 'not_found', 'Appointment not found.')
  const [settings, money, documents] = await Promise.all([getBookingSettingsFresh(), paidPaiseFor(ctx.appt.id), listDocumentsForAppointment(ctx.appt.id)])
  return ok(patientAppointmentDetail(ctx, { settings, paidPaise: money.paid, refundedPaise: money.refunded, documents, locale: patient.locale }))
})
