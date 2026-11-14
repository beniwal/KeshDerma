import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { asc, eq, or, sql, type SQL } from 'drizzle-orm'
import { can, doctorScope, requireRole } from '@/lib/auth/staff'
import { db, invoices, payment_events, payments, refunds as refundsTable, staff } from '@/lib/db'
import { Card, Chip, DetailList, EmptyState, PageHeader, StatusChip, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { CopyButton, SubmitButton } from '@/components/admin/client'
import { RefundForm } from '@/components/payments/admin/RefundForm'
import { formatDate, formatINR, formatPhone } from '@/lib/format'
import { isPast, paiseToDecimal } from '@/lib/payments/math'
import { isMockId, isMockMode } from '@/lib/razorpay/config'
import { cancelLinkAction, refundAction, resendLinkAction, resendReceiptAction, simulateLinkPaidAction } from '../actions'
import { DevChip, METHOD_LABELS, MockBanner, Notice, one, PaymentStatus } from '../_components/shared'

export const metadata: Metadata = { title: 'Payment' }
export const instant = false

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaymentDetailPage({ params, searchParams }: PageProps<'/admin/payments/[id]'>) {
  const user = await requireRole('payments')
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!UUID_RE.test(id)) notFound()
  const p = await db.query.payments.findFirst({
    with: {
      appointment: { columns: { id: true, ref: true, start_at: true, status: true, mode: true, payment_mode: true, doctor_id: true } },
      patient: { columns: { name: true, phone: true, email: true } },
    },
    where: eq(payments.id, id),
  })
  if (!p) notFound()
  // A doctor may open only payments for their own appointments.
  const scope = doctorScope(user)
  if (scope && p.appointment?.doctor_id !== scope.doctorId) notFound()
  const appt = p.appointment
  const patient = p.patient

  const isOwner = user.role === 'owner'
  // As before: refund rows are shown to owner and reception, webhook events to the owner, and the
  // "Created by" name to the owner (others see it only on payments they created).
  const refunds = scope
    ? []
    : db.select().from(refundsTable).where(eq(refundsTable.payment_id, id)).orderBy(asc(refundsTable.created_at)).all()
  const docs = db
    .select({ id: invoices.id, number: invoices.number, kind: invoices.kind, total_paise: invoices.total_paise, issued_at: invoices.issued_at, refund_id: invoices.refund_id })
    .from(invoices)
    .where(eq(invoices.payment_id, id))
    .orderBy(asc(invoices.issued_at))
    .all()
  const payload = (path: string) => sql`json_extract(${payment_events.payload}, ${path})`
  const eventMatches = [
    p.razorpay_payment_id && eq(payload('$.payload.payment.entity.id'), p.razorpay_payment_id),
    p.razorpay_order_id && eq(payload('$.payload.payment.entity.order_id'), p.razorpay_order_id),
    p.razorpay_payment_link_id && eq(payload('$.payload.payment_link.entity.id'), p.razorpay_payment_link_id),
    p.razorpay_payment_id && eq(payload('$.payload.refund.entity.payment_id'), p.razorpay_payment_id),
  ].filter((c): c is SQL => Boolean(c))
  const events =
    isOwner && eventMatches.length
      ? db
          .select({
            id: payment_events.id,
            event: payment_events.event,
            received_at: payment_events.received_at,
            processed_at: payment_events.processed_at,
            error: payment_events.error,
          })
          .from(payment_events)
          .where(or(...eventMatches))
          .orderBy(asc(payment_events.received_at))
          .limit(50)
          .all()
      : []
  const createdBy =
    p.created_by && (isOwner || p.created_by === user.id)
      ? db.select({ full_name: staff.full_name }).from(staff).where(eq(staff.user_id, p.created_by)).get()
      : undefined

  const canEdit = can(user, 'paymentsEdit')
  const canRefund = can(user, 'refunds') && ['captured', 'partially_refunded'].includes(p.status) && p.amount_paise - p.refunded_paise > 0
  const isLink = !!p.razorpay_payment_link_id
  const linkActive = isLink && p.status === 'created' && !isPast(p.link_expires_at)
  const mock = isMockId(p.razorpay_order_id) || isMockId(p.razorpay_payment_link_id) || isMockId(p.razorpay_payment_id)
  const refundable = p.amount_paise - p.refunded_paise
  const creditFor = new Map(docs.filter((d) => d.refund_id).map((d) => [d.refund_id!, d]))

  return (
    <>
      <PageHeader
        back={{ href: isLink ? '/admin/payments?tab=links' : '/admin/payments', label: isLink ? 'Payment links' : 'Payments' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {formatINR(p.amount_paise)}
            <PaymentStatus status={p.status} link={isLink} />
            {mock && <DevChip />}
          </span>
        }
        description={p.purpose}
      />
      <MockBanner show={mock && isMockMode()} />
      <Notice value={one(sp.notice)} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card title="Payment">
            <DetailList
              items={[
                ['Patient', patient ? <span key="p">{patient.name} · <a className="text-green-800 hover:underline" href={`tel:${patient.phone}`}>{formatPhone(patient.phone)}</a>{patient.email ? ` · ${patient.email}` : ''}</span> : '—'],
                ['Booking', appt ? <span key="b"><span className="font-mono">{appt.ref}</span> · {formatDate(appt.start_at, 'dateTime')} · <StatusChip status={appt.status} /></span> : 'Not linked to a booking'],
                ['Amount', <span key="a">{formatINR(p.amount_paise)}{p.refunded_paise ? ` (−${formatINR(p.refunded_paise)} refunded)` : ''}</span>],
                ['Method', p.method ? (METHOD_LABELS[p.method] ?? p.method) : '—'],
                ['Provider', p.provider === 'razorpay' ? 'Razorpay' : p.provider === 'cash' ? 'Cash at desk' : 'Manual (desk UPI / card)'],
                ['Created', formatDate(p.created_at, 'dateTime')],
                ['Paid', p.paid_at ? formatDate(p.paid_at, 'dateTime') : '—'],
                ['Receipt sent', p.receipt_sent_at ? formatDate(p.receipt_sent_at, 'dateTime') : '—'],
                ['Failed attempts', String(p.attempts)],
                ...(p.failure_reason ? ([['Last error', <span key="f" className="text-danger">{p.failure_reason}</span>]] as [string, React.ReactNode][]) : []),
                ...(createdBy ? ([['Created by', createdBy.full_name]] as [string, string][]) : []),
              ]}
            />
          </Card>

          <Card title="Razorpay">
            <DetailList
              items={[
                ['Order', p.razorpay_order_id ? <code key="o" className="text-xs">{p.razorpay_order_id}</code> : '—'],
                ['Payment', p.razorpay_payment_id ? <code key="p" className="text-xs">{p.razorpay_payment_id}</code> : '—'],
                ['Payment link', p.razorpay_payment_link_id ? <code key="l" className="text-xs">{p.razorpay_payment_link_id}</code> : '—'],
                [
                  'Link URL',
                  p.payment_link_url ? (
                    <span key="u" className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs break-all">{p.payment_link_url}</span>
                      <CopyButton text={p.payment_link_url} />
                    </span>
                  ) : (
                    '—'
                  ),
                ],
                ['Link expires', p.link_expires_at ? formatDate(p.link_expires_at, 'dateTime') : '—'],
              ]}
            />
            {isLink && canEdit && linkActive && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                <form action={resendLinkAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton variant="light" pendingLabel="Sending…">Resend on WhatsApp</SubmitButton>
                </form>
                <form action={cancelLinkAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton variant="light" pendingLabel="Cancelling…" confirm="Cancel this payment link?">Cancel link</SubmitButton>
                </form>
                {mock && isMockMode() && (
                  <form action={simulateLinkPaidAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <SubmitButton variant="outline" pendingLabel="Simulating…">Simulate patient paid (dev)</SubmitButton>
                  </form>
                )}
              </div>
            )}
          </Card>

          <Card title="Invoices and credit notes" padded={false}>
            {!docs.length ? (
              <p className="p-5 text-sm text-muted">{['captured', 'partially_refunded', 'refunded'].includes(p.status) ? 'The invoice is being generated.' : 'An invoice is issued when the payment is captured.'}</p>
            ) : (
              <ul className="divide-y divide-line">
                {docs.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span className="flex items-center gap-2">
                      {d.kind === 'credit_note' ? <Chip tone="gold">Credit note</Chip> : <Chip tone="green">Invoice</Chip>}
                      <span className="font-mono font-semibold">{d.number}</span>
                      <span className="text-muted">{formatDate(d.issued_at, 'date')} · {formatINR(d.total_paise)}</span>
                    </span>
                    <a href={`/api/invoices/${d.id}`} target="_blank" rel="noopener" className="font-semibold text-green-800 hover:underline" data-testid="invoice-pdf-link">
                      Download PDF
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && docs.some((d) => d.kind === 'invoice') && (
              <div className="border-t border-line px-5 py-3">
                <form action={resendReceiptAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton variant="light" pendingLabel="Sending…">Resend receipt and invoice</SubmitButton>
                </form>
              </div>
            )}
          </Card>

          {isOwner && (
            <Card title="Razorpay events" padded={false}>
              {!events.length ? (
                <p className="p-5 text-sm text-muted">No webhook events recorded for this payment yet.</p>
              ) : (
                <Table className="rounded-none border-0">
                  <THead>
                    <tr>
                      <TH>Received</TH>
                      <TH>Event</TH>
                      <TH>Result</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {events.map((e) => (
                      <TR key={e.id}>
                        <TD className="whitespace-nowrap text-muted">{formatDate(e.received_at, 'dateTime')}</TD>
                        <TD>
                          <span className="font-medium">{e.event}</span>
                          <code className="block text-[0.7rem] text-muted">{e.id}</code>
                        </TD>
                        <TD>
                          {e.processed_at ? <Chip tone={e.error ? 'gold' : 'green'}>processed</Chip> : <Chip tone="danger">pending retry</Chip>}
                          {e.error && <span className="mt-1 block max-w-xs text-xs text-muted">{e.error}</span>}
                        </TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Refunds" padded={false}>
            {!refunds.length ? (
              <div className="p-5">
                <EmptyState title="No refunds" />
              </div>
            ) : (
              <ul className="divide-y divide-line" data-testid="refund-list">
                {refunds.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{formatINR(r.amount_paise)}</span>
                      <StatusChip status={r.status === 'processed' ? 'captured' : r.status} label={r.status} />
                    </div>
                    <p className="mt-1 text-muted">{r.reason}</p>
                    <p className="mt-1 text-xs text-muted">
                      {formatDate(r.created_at, 'dateTime')}
                      {r.razorpay_refund_id ? ` · ${r.razorpay_refund_id}` : ''}
                    </p>
                    {creditFor.get(r.id) && (
                      <a href={`/api/invoices/${creditFor.get(r.id)!.id}`} target="_blank" rel="noopener" className="mt-1 inline-block text-xs font-semibold text-green-800 hover:underline">
                        Credit note {creditFor.get(r.id)!.number}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {canRefund && (
            <Card title="Issue a refund">
              <p className="mb-4 text-sm text-muted">Refundable balance: {formatINR(refundable)}. A credit note is issued against the invoice once the refund is processed.</p>
              <RefundForm action={refundAction} paymentId={p.id} refundableLabel={formatINR(refundable)} refundableRupees={paiseToDecimal(refundable)} provider={p.provider} />
            </Card>
          )}
          {!can(user, 'refunds') && ['captured', 'partially_refunded'].includes(p.status) && (
            <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">Refunds can be issued by the clinic owner.</p>
          )}
          {appt && (
            <p className="text-sm text-muted">
              Patient&apos;s payment page:{' '}
              <Link href={`/en/pay/${appt.ref}`} className="font-semibold text-green-800 hover:underline" target="_blank">
                /en/pay/{appt.ref}
              </Link>
            </p>
          )}
        </div>
      </div>
    </>
  )
}
