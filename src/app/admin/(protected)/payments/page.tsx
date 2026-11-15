import type { Metadata } from 'next'
import Link from 'next/link'
import { can, requireRole } from '@/lib/auth/staff'
import { PageHeader, Tabs } from '@/components/admin/ui'
import { parsePaymentFilters } from '@/lib/payments/admin'
import { isMockMode } from '@/lib/razorpay/config'
import { MockBanner, Notice, one } from './_components/shared'
import { PaymentsTab } from './_components/PaymentsTab'
import { LinksTab } from './_components/LinksTab'
import { InvoicesTab, parseInvoiceFilters } from './_components/InvoicesTab'
import { TotalsTab } from './_components/TotalsTab'

export const metadata: Metadata = { title: 'Payments & invoices' }
export const instant = false

const TABS = ['payments', 'links', 'invoices', 'totals'] as const
type Tab = (typeof TABS)[number]

export default async function PaymentsPage({ searchParams }: PageProps<'/admin/payments'>) {
  const user = await requireRole('payments')
  const sp = await searchParams
  const tab: Tab = (TABS as readonly string[]).includes(one(sp.tab)) ? (one(sp.tab) as Tab) : 'payments'
  const page = Math.max(1, Number(one(sp.page)) || 1)
  const canEdit = can(user, 'paymentsEdit')

  return (
    <>
      <PageHeader
        title="Payments & invoices"
        description="Online payments, payment links, desk payments, GST invoices and refunds."
        actions={
          canEdit ? (
            <>
              <Link href="/admin/payments/desk" className="inline-flex h-10 items-center rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
                Record desk payment
              </Link>
              <Link href="/admin/payments/links/new" className="inline-flex h-10 items-center rounded-full bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
                New payment link
              </Link>
            </>
          ) : undefined
        }
      />
      <MockBanner show={isMockMode()} />
      <Notice value={one(sp.notice)} />
      <Tabs
        active={tab}
        items={[
          { key: 'payments', label: 'Payments', href: '/admin/payments' },
          { key: 'links', label: 'Payment links', href: '/admin/payments?tab=links' },
          { key: 'invoices', label: 'Invoices', href: '/admin/payments?tab=invoices' },
          { key: 'totals', label: 'Daily totals', href: '/admin/payments?tab=totals' },
        ]}
      />
      {tab === 'payments' && <PaymentsTab user={user} filters={parsePaymentFilters(sp)} page={page} />}
      {tab === 'links' && <LinksTab user={user} filters={parsePaymentFilters({})} page={page} canEdit={canEdit} />}
      {tab === 'invoices' && <InvoicesTab filters={parseInvoiceFilters(sp)} page={page} canEdit={canEdit} />}
      {tab === 'totals' && <TotalsTab user={user} sp={sp} />}
    </>
  )
}
