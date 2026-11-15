import Link from 'next/link'
import { EmptyState, Pagination, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { CopyButton, SubmitButton } from '@/components/admin/client'
import { formatDate, formatPhone } from '@/lib/format'
import { listPayments, type PaymentFilters } from '@/lib/payments/admin'
import type { StaffUser } from '@/lib/auth/staff'
import { isMockId } from '@/lib/razorpay/config'
import { isPast } from '@/lib/payments/math'
import { cancelLinkAction, resendLinkAction } from '../actions'
import { DevChip, Money, PaymentStatus } from './shared'

const PAGE_SIZE = 30

export async function LinksTab({ user, filters, page, canEdit }: { user: StaffUser; filters: PaymentFilters; page: number; canEdit: boolean }) {
  const { rows, count } = await listPayments(user, { ...filters, links: true }, page, PAGE_SIZE)
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Razorpay payment links sent on WhatsApp for consultations, follow-ups and products.</p>
        {canEdit && (
          <Link href="/admin/payments/links/new" className="inline-flex h-10 items-center rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">
            New payment link
          </Link>
        )}
      </div>
      {!rows.length ? (
        <EmptyState title="No payment links yet" description="Create one to collect a fee over WhatsApp with UPI, card or netbanking." />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Created</TH>
              <TH>Patient</TH>
              <TH>Purpose</TH>
              <TH>Amount</TH>
              <TH>Status</TH>
              <TH>Link</TH>
              {canEdit && <TH className="text-right">Actions</TH>}
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const patient = r.patient
              const expired = r.status === 'created' && isPast(r.link_expires_at)
              const active = r.status === 'created' && !expired
              return (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap text-muted">
                    <Link href={`/admin/payments/${r.id}`} className="font-medium text-green-900 hover:underline">
                      {formatDate(r.created_at, 'dateTime')}
                    </Link>
                    {r.link_expires_at && (
                      <span className="block text-xs">{expired ? 'expired' : 'expires'} {formatDate(r.link_expires_at, 'date')}</span>
                    )}
                  </TD>
                  <TD>
                    <span className="font-semibold">{patient?.name ?? '—'}</span>
                    {patient && <span className="block text-xs text-muted">{formatPhone(patient.phone)}</span>}
                  </TD>
                  <TD>
                    <span className="line-clamp-2 max-w-[16rem]">{r.purpose}</span>
                  </TD>
                  <TD>
                    <Money paise={r.amount_paise} refunded={r.refunded_paise} />
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {expired ? <PaymentStatus status="cancelled" /> : <PaymentStatus status={r.status} link />}
                      {isMockId(r.razorpay_payment_link_id) && <DevChip />}
                    </div>
                  </TD>
                  <TD>
                    {r.payment_link_url ? (
                      <span className="flex items-center gap-2">
                        <span className="max-w-[10rem] truncate font-mono text-xs text-muted">{r.payment_link_url.replace('https://', '')}</span>
                        <CopyButton text={r.payment_link_url} />
                      </span>
                    ) : (
                      '—'
                    )}
                  </TD>
                  {canEdit && (
                    <TD className="text-right">
                      {active && (
                        <div className="flex justify-end gap-2">
                          <form action={resendLinkAction}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="return" value="list" />
                            <SubmitButton variant="light" pendingLabel="Sending…" className="h-8 px-3 text-xs">
                              Resend
                            </SubmitButton>
                          </form>
                          <form action={cancelLinkAction}>
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="return" value="list" />
                            <SubmitButton variant="light" pendingLabel="Cancelling…" className="h-8 px-3 text-xs" confirm="Cancel this payment link? The patient will no longer be able to pay with it.">
                              Cancel
                            </SubmitButton>
                          </form>
                        </div>
                      )}
                    </TD>
                  )}
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count} hrefFor={(p) => `/admin/payments?tab=links&page=${p}`} />
    </>
  )
}
