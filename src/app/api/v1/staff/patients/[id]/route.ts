import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { patientDetailView } from '@/lib/api/v1/staff-views'
import { patientUpdateRequest } from '@/lib/api/v1/contract/staff'
import { canEditPatients, getPatientDetail, updatePatientContact } from '@/lib/patients/admin'

/** A patient with visits, and payments, invoices and feedback where the role allows. */
export const GET = withApi<{ id: string }>({ auth: 'staff', permission: 'patients' }, async ({ staff, params }) => {
  const detail = await getPatientDetail(staff, params.id)
  if (!detail) throw new ApiError(404, 'not_found', 'Patient not found.')
  return ok(patientDetailView(detail))
})

/** Contact details and notes (owner and reception). */
export const PATCH = withApi<{ id: string }>({ auth: 'staff', permission: 'patients' }, async ({ staff, params, body }) => {
  if (!canEditPatients(staff)) throw new ApiError(403, 'forbidden', 'Only the front desk can edit patient details.')
  const input = parse(patientUpdateRequest, body)
  const detail = await getPatientDetail(staff, params.id)
  if (!detail) throw new ApiError(404, 'not_found', 'Patient not found.')
  await updatePatientContact(staff, params.id, { name: input.name, email: input.email || null, locale: input.locale, notes: input.notes || null })
  return ok(patientDetailView((await getPatientDetail(staff, params.id))!))
})
