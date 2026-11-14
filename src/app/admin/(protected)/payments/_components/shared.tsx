import type { ReactNode } from 'react'
import { Chip, StatusChip } from '@/components/admin/ui'
import { formatINR } from '@/lib/format'

export const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

const NOTICES: Record<string, string> = {
  link_sent: 'Payment link created and sent on WhatsApp.',
  link_resent: 'Payment link sent again.',
  link_cancelled: 'Payment link cancelled.',
  link_paid: 'Simulated payment recorded (development).',
  receipt_sent: 'Receipt and invoice sent to the patient.',
  refunded: 'Refund issued. The credit note is generated once the refund is processed.',
  desk_recorded: 'Desk payment recorded; invoice issued and receipt sent.',
}

/** Banner for ?notice=… after a redirecting action. "error:<text>" renders as an error. */
export function Notice({ value }: { value: string }) {
  if (!value) return null
  if (value.startsWith('error:')) {
    return (
      <p role="alert" className="mb-4 rounded-xl border border-danger/25 bg-danger-50 px-4 py-2.5 text-sm text-danger">
        {value.slice(6)}
      </p>
    )
  }
  const text = NOTICES[value]
  if (!text) return null
  return (
    <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900" data-testid="admin-notice">
      {text}
    </p>
  )
}

const STATUS_LABELS: Record<string, string> = {
  created: 'Awaiting payment',
  authorized: 'Authorized',
  captured: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
  partially_refunded: 'Part refunded',
  cancelled: 'Cancelled',
}

export function PaymentStatus({ status, link }: { status: string; link?: boolean }) {
  return <StatusChip status={status} label={status === 'created' && link ? 'Link sent' : (STATUS_LABELS[status] ?? status)} />
}

export const METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Netbanking',
  wallet: 'Wallet',
  emi: 'EMI',
  paylater: 'Pay later',
  cash: 'Cash',
  other: 'Other',
}

export function MethodCell({ method, provider }: { method: string | null; provider: string }) {
  return (
    <span className="whitespace-nowrap">
      {method ? (METHOD_LABELS[method] ?? method) : '—'}
      <span className="block text-xs text-muted">{provider === 'razorpay' ? 'Razorpay' : provider === 'cash' ? 'Desk (cash)' : 'Desk'}</span>
    </span>
  )
}

export function Money({ paise, refunded }: { paise: number; refunded?: number }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="font-semibold">{formatINR(paise)}</span>
      {refunded ? <span className="block text-xs text-muted">−{formatINR(refunded)} refunded</span> : null}
    </span>
  )
}

export function MockBanner({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <p className="mb-4 rounded-xl border-2 border-dashed border-gold-400 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
      Development mode: Razorpay keys are not set, so orders, links and refunds use mock ids and the payment simulator. No real
      money moves.
    </p>
  )
}

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <form className="mb-4 grid grid-cols-2 gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3 lg:grid-cols-[repeat(6,minmax(0,1fr))_auto]" role="search">
      {children}
    </form>
  )
}

export function MiniField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted">
      {label}
      {children}
    </label>
  )
}

export const miniControl =
  'h-10 w-full rounded-xl border border-line-strong bg-white px-3 text-sm text-ink focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none'

export function DevChip() {
  return <Chip tone="gold">mock</Chip>
}
