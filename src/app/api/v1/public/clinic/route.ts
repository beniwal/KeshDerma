import { withApi } from '@/lib/api/v1/handler'
import { ok, parse, queryOf } from '@/lib/api/v1/http'
import { clinicInfoView } from '@/lib/api/v1/patient-views'
import { localeQuery } from '@/lib/api/v1/contract/patient'
import { getClinicFresh } from '@/lib/settings'

/** Address, phone, WhatsApp, map and opening hours. */
export const GET = withApi({ auth: 'none' }, async ({ req }) => {
  const q = parse(localeQuery, queryOf(req))
  return ok(clinicInfoView(await getClinicFresh(), q.locale))
})
