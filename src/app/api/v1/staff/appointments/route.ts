import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, okPage, parse, queryOf } from '@/lib/api/v1/http'
import { appointmentSummary } from '@/lib/api/v1/staff-views'
import { appointmentsQuery, walkInRequest, type WalkInResponse } from '@/lib/api/v1/contract/staff'
import { queryAppointments, type AppointmentFilters } from '@/lib/booking/admin'
import { createStaffBooking } from '@/lib/booking/staff-ops'
import { addDays, istDayRange } from '@/lib/time'
import { normalizePhone } from '@/lib/phone'

/** Appointments by tab or day, or a range of up to 14 days for the calendar. Doctors see only their own. */
export const GET = withApi({ auth: 'staff', permission: 'appointments' }, async ({ req, staff }) => {
  const q = parse(appointmentsQuery, queryOf(req))
  const filters: AppointmentFilters = {
    tab: q.tab,
    view: 'list',
    date: q.date ?? null,
    status: q.status ?? null,
    service: q.service ?? null,
    payment: q.payment ?? null,
    source: q.source ?? null,
    doctor: null,
    q: q.q,
    page: q.page,
  }
  let range: { from: Date; to: Date } | undefined
  if (q.from || q.to) {
    if (!q.from || !q.to || q.to < q.from || addDays(q.from, 13) < q.to) {
      throw new ApiError(400, 'validation_failed', 'Give from and to, at most 14 days apart.', { to: 'At most 14 days after from.' })
    }
    range = { from: istDayRange(q.from).start, to: istDayRange(q.to).end }
  }
  const { rows, count } = await queryAppointments(staff, filters, { pageSize: q.page_size, range })
  return okPage(rows.map(appointmentSummary), { page: range ? 1 : q.page, page_size: range ? rows.length : q.page_size, total: count })
})

/** Walk-in or phone booking by the front desk. Not for doctors. */
export const POST = withApi({ auth: 'staff', permission: 'appointments', idempotent: true }, async ({ body, staff }) => {
  if (staff.role === 'doctor') throw new ApiError(403, 'forbidden', 'Ask the front desk to book appointments.')
  const input = parse(walkInRequest, body)
  const phone = normalizePhone(input.phone)
  if (!phone) throw new ApiError(400, 'validation_failed', 'Enter a valid mobile number.', { phone: 'Use a 10-digit Indian mobile or +country code.' })
  const result = await createStaffBooking(staff, {
    serviceSlug: input.service,
    mode: input.mode,
    startISO: input.start,
    name: input.name,
    phone,
    email: input.email || null,
    concern: input.concern || null,
    source: input.source,
    locale: input.locale,
    enquiryId: input.enquiry_id ?? null,
    notifyPatient: input.notify,
    arrived: input.arrived,
  })
  if (!result.ok) {
    if (result.code === 'slot_taken') throw new ApiError(409, 'slot_taken', result.error, { start: 'Taken' })
    throw new ApiError(result.code === 'failed' ? 500 : 422, result.code === 'failed' ? 'internal_error' : 'unprocessable', result.error)
  }
  const response: WalkInResponse = { appointment_id: result.appointmentId }
  return ok(response, 201)
})
