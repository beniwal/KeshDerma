'use client'
import type { CheckoutInit } from '@/lib/payments'
import { CheckoutPanel } from '@/components/payments/CheckoutPanel'

/**
 * Booking step 5. A thin wrapper so the booking flow depends on one stable component while the
 * payments workstream owns the checkout itself. With no order (`init` null, e.g. payments
 * disabled) it renders a clearly marked placeholder; the page offers pay-at-clinic beside it.
 */
export function PaymentStep(props: {
  locale: 'en' | 'hi'
  appointmentRef: string
  init: CheckoutInit | null
  patient: { name: string; phone: string; email?: string | null }
  holdExpiresAt: string | null
  successUrl: string
  serviceName: string
  placeholder: string
}) {
  if (!props.init) {
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-gold-400 bg-gold-50 p-5 text-sm text-gold-800" data-testid="payment-placeholder">
        {props.placeholder}
      </div>
    )
  }
  return (
    <CheckoutPanel
      locale={props.locale}
      appointmentRef={props.appointmentRef}
      init={props.init}
      patient={props.patient}
      holdExpiresAt={props.holdExpiresAt}
      successUrl={props.successUrl}
      serviceName={props.serviceName}
    />
  )
}
