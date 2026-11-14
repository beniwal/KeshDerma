import type { Metadata } from 'next'
import Link from 'next/link'
import { and, count, desc, eq, inArray, or } from 'drizzle-orm'
import { requireRole, doctorScope } from '@/lib/auth/staff'
import { db, appointments, patients } from '@/lib/db'
import { contains } from '@/lib/db/sql'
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
  // Doctors only see patients they have appointments with, and only those appointments.
  const scope = doctorScope(user)
  const digits = q.replace(/\D/g, '')
  const where = and(
    scope ? inArray(patients.id, db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId))) : undefined,
    q ? (digits.length >= 4 ? or(contains(patients.name, q), contains(patients.phone, digits)) : or(contains(patients.name, q), contains(patients.email, q))) : undefined,
  )
  const rows = db.query.patients.findMany({
    columns: { id: true, name: true, phone: true, email: true, locale: true, created_at: true },
    with: { appointments: { columns: { start_at: true, status: true }, where: scope ? eq(appointments.doctor_id, scope.doctorId) : undefined } },
    where,
    orderBy: [desc(patients.created_at)],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  }).sync()
  const total = db.select({ n: count() }).from(patients).where(where).get()?.n ?? 0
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
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(n) => `/admin/patients?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`} />
        </>
      )}
    </>
  )
}
