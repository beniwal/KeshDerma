import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { asc } from 'drizzle-orm'
import { requireRole, can } from '@/lib/auth/staff'
import { db, services as servicesTable } from '@/lib/db'
import { PageHeader, Table, THead, TH, TR, TD, Chip, EmptyState } from '@/components/admin/ui'
import { formatINR } from '@/lib/format'
import { hasHindi, tx } from '@/lib/i18n-text'

export const metadata: Metadata = { title: 'Services & fees' }
export const instant = false

const PAY = { online: 'Online only', at_clinic: 'Pay later only', both: 'Online or pay later' } as const

export default async function ServicesPage({ searchParams }: PageProps<'/admin/services'>) {
  const user = await requireRole('services')
  const sp = await searchParams
  // Staff see every service, including inactive and staff-only ones.
  const services = db.select().from(servicesTable).orderBy(asc(servicesTable.sort), asc(servicesTable.created_at)).all()
  const canEdit = can(user, 'servicesEdit')
  const saved = typeof sp.saved === 'string' ? sp.saved : ''

  return (
    <>
      <PageHeader
        title="Services & fees"
        description="What patients can book, for how long and at what fee. Changes show on the website and booking page immediately."
        actions={
          canEdit ? (
            <Link href="/admin/services/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
              <Plus className="size-4" aria-hidden /> New service
            </Link>
          ) : undefined
        }
      />
      {saved && (
        <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          Saved “{saved}”.
        </p>
      )}
      {!services.length ? (
        <EmptyState title="No services yet" description="Add the consultations patients can book online." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Service</TH>
              <TH>Duration</TH>
              <TH>Fee</TH>
              <TH>Modes</TH>
              <TH>Payment</TH>
              <TH>Visibility</TH>
            </tr>
          </THead>
          <tbody>
            {services.map((s) => (
              <TR key={s.id} className={s.active ? '' : 'opacity-60'}>
                <TD>
                  <Link href={`/admin/services/${s.id}`} className="font-semibold text-green-900 hover:underline">
                    {tx(s.name, 'en')}
                  </Link>
                  <div className="text-xs text-muted">
                    {s.slug}
                    {!hasHindi(s.name) && <span className="ml-2 text-gold-700">· Hindi name missing</span>}
                  </div>
                </TD>
                <TD>{s.duration_min} min</TD>
                <TD className="whitespace-nowrap">
                  {s.fee_paise > 0 ? formatINR(s.fee_paise) : 'Free'}
                  {Number(s.gst_rate) > 0 && <div className="text-xs text-muted">+ GST {Number(s.gst_rate)}%</div>}
                </TD>
                <TD>
                  <div className="flex flex-wrap gap-1">
                    {s.modes.map((m) => (
                      <Chip key={m} tone="neutral">
                        {m === 'video' ? 'Video' : 'In clinic'}
                      </Chip>
                    ))}
                  </div>
                </TD>
                <TD>{PAY[s.payment_options as keyof typeof PAY] ?? s.payment_options}</TD>
                <TD>
                  {!s.active ? <Chip tone="muted">Inactive</Chip> : s.show_online ? <Chip tone="green">On website</Chip> : <Chip tone="gold">Staff only</Chip>}
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
    </>
  )
}
