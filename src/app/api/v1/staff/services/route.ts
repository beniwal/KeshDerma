import { asc } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import type { ServiceOption } from '@/lib/api/v1/contract/staff'
import { db, services } from '@/lib/db'
import { tx } from '@/lib/i18n-text'

/** Every service, including ones hidden from the website (the desk can still book them). */
export const GET = withApi({ auth: 'staff', permission: 'appointments' }, async () => {
  const rows = db.select().from(services).orderBy(asc(services.sort)).all()
  const items: ServiceOption[] = rows.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: tx(s.name, 'en'),
    duration_min: s.duration_min,
    fee_paise: s.fee_paise,
    modes: s.modes,
    active: s.active,
    show_online: s.show_online,
  }))
  return ok(items)
})
