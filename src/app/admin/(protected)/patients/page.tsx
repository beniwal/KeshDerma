import type { Metadata } from 'next'
import Link from 'next/link'
import { requireRole } from '@/lib/auth/staff'
import { sessionDb } from '@/lib/supabase/clients'
import { PageHeader, Table, THead, TH, TR, TD, EmptyState, SearchBox, Pagination } from '@/components/admin/ui'
import { formatDate, formatPhone } from '@/lib/format'
import { nowMs } from '@/lib/booking/admin'

export const metadata: Metadata = { title: 'Patients' }
export const instant = false

const PAGE_SIZE = 30

export default async function PatientsPage({ searchParams }: PageProps<'/admin/patients'>) {
  await requireRole('patients')
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : ''
  const page = Math.max(1, Number(sp.page) || 1)
  // Session client: doctors only see patients they have appointments with (RLS).
  const db = await sessionDb()
  let query = db
    .from('patients')
    .select('id, name, phone, email, locale, created_at, appointments(start_at, status)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (q) {
    const name = q.replace(/[%,()*]/g, '')
    const digits = q.replace(/\D/g, '')
    query = query.or(digits.length >= 4 ? `name.ilike.%${name}%,phone.ilike.%${digits}%` : `name.ilike.%${name}%,email.ilike.%${name}%`)
  }
  const { data: rows, count } = await query
  const now = nowMs()

  return (
    <>
      <PageHeader title="Patients" description="Everyone who has booked online, by phone or at the desk." />
      <div className="mb-4">
        <SearchBox defaultValue={q} placeholder="Search name, phone or email" />
      </div>
      {!rows?.length ? (
        <EmptyState title={q ? 'No patients match' : 'No patients yet'} description="Patients are created automatically with their first booking." />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((p) => (
              <li key={p.id}>
                <Link href={`/admin/patients/${p.id}`} className="block rounded-2xl border border-line bg-white px-4 py-3">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="block text-xs text-muted">
                    {formatPhone(p.phone)} · {p.appointments?.length ?? 0} visit(s)
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Table>
              <THead>
                <tr>
                  <TH>Patient</TH>
                  <TH>Contact</TH>
                  <TH>Visits</TH>
                  <TH>Last / next</TH>
                  <TH>Since</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((p) => {
                  const appts = (p.appointments ?? []).filter((a) => a.status !== 'expired')
                  const past = appts.filter((a) => Date.parse(a.start_at) < now).sort((a, b) => b.start_at.localeCompare(a.start_at))[0]
                  const next = appts.filter((a) => Date.parse(a.start_at) >= now && (a.status === 'confirmed' || a.status === 'held')).sort((a, b) => a.start_at.localeCompare(b.start_at))[0]
                  return (
                    <TR key={p.id}>
                      <TD>
                        <Link href={`/admin/patients/${p.id}`} className="font-semibold text-green-900 hover:underline">
                          {p.name}
                        </Link>
                        {p.locale === 'hi' && <span className="ml-2 text-xs text-muted">हिं</span>}
                      </TD>
                      <TD>
                        {formatPhone(p.phone)}
                        {p.email && <div className="text-xs text-muted">{p.email}</div>}
                      </TD>
                      <TD>{appts.length}</TD>
                      <TD className="text-sm">
                        {past ? formatDate(past.start_at, 'date') : '—'}
                        {next && <div className="text-xs font-semibold text-green-800">Next {formatDate(next.start_at, 'dateTime')}</div>}
                      </TD>
                      <TD className="text-muted">{formatDate(p.created_at, 'date')}</TD>
                    </TR>
                  )
                })}
              </tbody>
            </Table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(n) => `/admin/patients?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
        </>
      )}
    </>
  )
}
