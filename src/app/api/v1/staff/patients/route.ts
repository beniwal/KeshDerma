import { withApi } from '@/lib/api/v1/handler'
import { okPage, parse, queryOf } from '@/lib/api/v1/http'
import { patientSummary } from '@/lib/api/v1/staff-views'
import { patientsQuery } from '@/lib/api/v1/contract/staff'
import { listPatients } from '@/lib/patients/admin'

/** Search patients by name, phone or email. Doctors see only their own patients. */
export const GET = withApi({ auth: 'staff', permission: 'patients' }, async ({ req, staff }) => {
  const q = parse(patientsQuery, queryOf(req))
  const { rows, count } = await listPatients(staff, { q: q.q, page: q.page, pageSize: q.page_size })
  const now = Date.now()
  return okPage(
    rows.map((p) => patientSummary(p, now)),
    { page: q.page, page_size: q.page_size, total: count },
  )
})
