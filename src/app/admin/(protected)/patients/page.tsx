import type { Metadata } from 'next'
import Link from 'next/link'
import { requireRole } from '@/lib/auth/staff'
import { lastAndNextVisit, listPatients } from '@/lib/patients/admin'
import { PageHeader, Table, THead, TH, TR, TD, EmptyState, SearchBox, Pagination } from '@/components/admin/ui'
import { formatDate, formatPhone } from '@/lib/format'
import { nowMs } from '@/lib/booking/admin'

export const metadata: Metadata = { title: 'Patients' }
export const instant = false

const PAGE_SIZE = 30

export default async function PatientsPage({ searchParams }: PageProps<'/admin/patients'>) {
  const user = await requireRole('patients')
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : ''
  const page = Math.max(1, Number(sp.page) || 1)
  const { rows, count: total } = await listPatients(user, { q, page, pageSize: PAGE_SIZE })
  const now = nowMs()

  return (
    <>
      <PageHeader title="Patients" description="Everyone who has booked online, by phone or at the desk." />
      <div className="mb-4">
        <SearchBox defaultValue={q} placeholder="Search name, phone or email" />
      </div>
      {!rows.length ? (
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
                  const { visits, last: past, next } = lastAndNextVisit(p.appointments ?? [], now)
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
                      <TD>{visits}</TD>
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
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(n) => `/admin/patients?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
        </>
      )}
    </>
  )
}
