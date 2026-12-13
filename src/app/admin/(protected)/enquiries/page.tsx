import type { Metadata } from 'next'
import Link from 'next/link'
import { requireRole, can } from '@/lib/auth/staff'
import { ENQUIRY_STATUSES as STATUSES, enquiryCounts, isEnquiryStatus, listEnquiries } from '@/lib/enquiries/admin'
import { PageHeader, Table, THead, TH, TR, TD, Chip, StatusChip, EmptyState, Tabs, SearchBox, Pagination } from '@/components/admin/ui'
import { bookingProgress } from './progress'
import { formatDate, formatPhone } from '@/lib/format'
import { waLink } from '@/lib/phone'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { setEnquiryStatus } from './actions'

export const metadata: Metadata = { title: 'Enquiries' }
export const instant = false

const PAGE_SIZE = 25

export default async function EnquiriesPage({ searchParams }: PageProps<'/admin/enquiries'>) {
  const user = await requireRole('enquiries')
  const sp = await searchParams
  const status = sp.status === 'all' || isEnquiryStatus(sp.status) ? sp.status : 'new'
  const q = typeof sp.q === 'string' ? sp.q.trim() : ''
  const page = Math.max(1, Number(sp.page) || 1)

  // Every staff role with this permission sees all enquiries; editing is limited by enquiriesEdit.
  const { rows, count: total } = await listEnquiries({ status, q, page, pageSize: PAGE_SIZE })
  const counts = await enquiryCounts()
  const canEdit = can(user, 'enquiriesEdit')

  return (
    <>
      <PageHeader
        title="Enquiries"
        description="Call-back requests, and patients who started booking online. An unfinished booking stays in New so you can call the patient back."
      />
      <Tabs
        active={status}
        items={[
          ...STATUSES.map((s) => ({ key: s, label: s[0].toUpperCase() + s.slice(1), href: `/admin/enquiries?status=${s}`, count: counts[s] })),
          { key: 'all', label: 'All', href: '/admin/enquiries?status=all' },
        ]}
      />
      <div className="mb-4">
        <SearchBox defaultValue={q} placeholder="Search name or phone" hidden={{ status }} />
      </div>
      {!rows.length ? (
        <EmptyState title="No enquiries here" description="New requests from the call-back form, and patients who start booking online, appear in the New tab." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Received</TH>
              <TH>Patient</TH>
              <TH>Concern</TH>
              <TH>Status</TH>
              <TH className="text-right">Actions</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const { assigned } = r
              return (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap text-muted">{formatDate(r.created_at, 'dateTime')}</TD>
                  <TD>
                    <Link href={`/admin/enquiries/${r.id}`} className="font-semibold text-green-900 hover:underline">
                      {r.name}
                    </Link>
                    <div className="text-xs text-muted">{formatPhone(r.phone)}</div>
                  </TD>
                  <TD>
                    <div className="max-w-sm">
                      {r.kind === 'booking' && (
                        <div className="mb-1">
                          <Chip tone={r.status === 'booked' ? 'green' : 'gold'}>{bookingProgress(r.status, r.appointment)}</Chip>
                        </div>
                      )}
                      {r.concern && <span className="font-medium capitalize">{r.concern}</span>}
                      {r.message && <p className="line-clamp-2 text-xs text-muted">{r.message}</p>}
                      {r.preferred_time && <p className="text-xs text-muted">Prefers: {r.preferred_time}</p>}
                    </div>
                  </TD>
                  <TD>
                    <StatusChip status={r.status} />
                    {assigned && <div className="mt-1 text-xs text-muted">{assigned.full_name}</div>}
                  </TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-2">
                      <a
                        href={waLink(r.phone, `Hello ${r.name}, this is KeshDerma Clinic replying to your enquiry.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1fa855] px-3 text-xs font-semibold text-white"
                      >
                        <WhatsAppIcon size={14} /> Reply
                      </a>
                      {canEdit && r.status === 'new' && (
                        <form action={setEnquiryStatus}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="status" value="contacted" />
                          <button className="h-8 rounded-full border border-line-strong bg-white px-3 text-xs font-semibold hover:border-green-700">Contacted</button>
                        </form>
                      )}
                    </div>
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        hrefFor={(p) => `/admin/enquiries?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}&page=${p}`}
      />
    </>
  )
}
