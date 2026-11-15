import { and, asc, eq } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ok, parse, queryOf } from '@/lib/api/v1/http'
import { publicServiceView } from '@/lib/api/v1/patient-views'
import { localeQuery, type PublicService } from '@/lib/api/v1/contract/patient'
import { db, services } from '@/lib/db'

/** Services patients can book (the same ones the website offers). */
export const GET = withApi({ auth: 'none' }, async ({ req }) => {
  const q = parse(localeQuery, queryOf(req))
  const rows = db
    .select()
    .from(services)
    .where(and(eq(services.active, true), eq(services.show_online, true)))
    .orderBy(asc(services.sort))
    .all()
  return ok<PublicService[]>(rows.map((s) => publicServiceView(s, q.locale)))
})
