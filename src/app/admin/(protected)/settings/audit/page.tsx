import type { Metadata } from 'next'
import { count, desc, eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, audit_log } from '@/lib/db'
import { Table, THead, TH, TR, TD, Pagination, EmptyState, Select } from '@/components/admin/ui'
import { formatDate } from '@/lib/format'

export const metadata: Metadata = { title: 'Audit log' }
export const instant = false

const PAGE_SIZE = 50
const ENTITIES = ['appointment', 'payment', 'refund', 'invoice', 'payment_link', 'settings', 'staff', 'results_case', 'testimonial', 'content_page', 'blog_post', 'service', 'schedule', 'time_off', 'enquiry', 'media']

function summarize(v: unknown): string {
  if (v == null) return ''
  const s = JSON.stringify(v)
  return s.length > 160 ? `${s.slice(0, 160)}…` : s
}

export default async function AuditPage({ searchParams }: PageProps<'/admin/settings/audit'>) {
  await requireRole('settings')
  const sp = await searchParams
  const entity = typeof sp.entity === 'string' && ENTITIES.includes(sp.entity) ? sp.entity : ''
  const page = Math.max(1, Number(sp.page) || 1)
  const where = entity ? eq(audit_log.entity, entity) : undefined
  const data = await db
    .select()
    .from(audit_log)
    .where(where)
    // Same-millisecond entries keep their insertion order (the id is an increasing integer).
    .orderBy(desc(audit_log.created_at), desc(audit_log.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE)
  const [totalRow] = await db.select({ n: count() }).from(audit_log).where(where)
  const total = totalRow?.n ?? 0

  return (
    <>
      <form className="mb-4 flex items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Filter</span>
          <Select name="entity" defaultValue={entity} className="h-10 w-56">
            <option value="">Everything</option>
            {ENTITIES.map((e) => (
              <option key={e} value={e}>
                {e.replace('_', ' ')}
              </option>
            ))}
          </Select>
        </label>
        <button className="h-10 rounded-xl border border-line-strong bg-white px-4 text-sm font-medium">Apply</button>
      </form>
      {!data.length ? (
        <EmptyState title="No entries yet" description="Changes to appointments, payments, consent, settings and staff are recorded here." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>When</TH>
              <TH>Who</TH>
              <TH>Action</TH>
              <TH>Change</TH>
            </tr>
          </THead>
          <tbody>
            {data.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap text-muted">{formatDate(r.created_at, 'dateTime')}</TD>
                <TD className="text-xs">{r.actor_email}</TD>
                <TD>
                  <div className="font-medium">{r.action}</div>
                  <div className="text-xs text-muted">
                    {r.entity} {r.entity_id ? `· ${r.entity_id.slice(0, 8)}` : ''}
                  </div>
                </TD>
                <TD className="max-w-md">
                  {r.before != null && <div className="truncate font-mono text-[0.7rem] text-muted">− {summarize(r.before)}</div>}
                  {r.after != null && <div className="truncate font-mono text-[0.7rem]">+ {summarize(r.after)}</div>}
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => `/admin/settings/audit?${entity ? `entity=${entity}&` : ''}page=${p}`} />
    </>
  )
}
