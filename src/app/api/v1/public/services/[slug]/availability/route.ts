import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse, queryOf } from '@/lib/api/v1/http'
import { availabilityView } from '@/lib/api/v1/staff-views'
import { publicAvailabilityQuery } from '@/lib/api/v1/contract/patient'
import { getAvailability } from '@/lib/booking/data'
import { tx } from '@/lib/i18n-text'

/** Free times for a service under the public booking rules (lead time, horizon, daily cap). */
export const GET = withApi<{ slug: string }>({ auth: 'none' }, async ({ req, params }) => {
  const q = parse(publicAvailabilityQuery, queryOf(req))
  const result = await getAvailability(params.slug, q.from ?? null, q.days)
  if (!result) throw new ApiError(404, 'not_found', 'This service is not available for online booking.')
  return ok(availabilityView({ ...result.service, name: tx(result.service.name, q.locale) }, result.days))
})
