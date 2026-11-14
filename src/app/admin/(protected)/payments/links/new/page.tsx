import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { Card, PageHeader } from '@/components/admin/ui'
import { PaymentLinkForm } from '@/components/payments/admin/PaymentLinkForm'
import { tx } from '@/lib/i18n-text'
import { paiseToDecimal } from '@/lib/payments/math'
import { isMockMode } from '@/lib/razorpay/config'
import { createPaymentLinkAction } from '../../actions'
import { MockBanner, one } from '../../_components/shared'

export const metadata: Metadata = { title: 'New payment link' }
export const instant = false

/** Prefill from ?ref=<booking ref> (e.g. linked from an appointment) or explicit query values. */
export default async function NewPaymentLinkPage({ searchParams }: PageProps<'/admin/payments/links/new'>) {
  await requireRole('paymentsEdit')
  const sp = await searchParams
  const ref = one(sp.ref).trim().toUpperCase()
  let defaults: Parameters<typeof PaymentLinkForm>[0]['defaults'] = {
    name: one(sp.name),
    phone: one(sp.phone),
    email: one(sp.email),
    amount: one(sp.amount),
    purpose: one(sp.purpose),
    ref: /^[A-Z0-9]{8}$/.test(ref) ? ref : '',
  }
  if (defaults.ref) {
    const { data: appt } = await serviceDb()
      .from('appointments')
      .select('ref, fee_paise, locale, services(name), patients(name, phone, email)')
      .eq('ref', defaults.ref)
      .maybeSingle()
    if (appt) {
      const patient = appt.patients as unknown as { name: string; phone: string; email: string | null } | null
      defaults = {
        ...defaults,
        name: defaults.name || patient?.name,
        phone: defaults.phone || patient?.phone,
        email: defaults.email || patient?.email || '',
        amount: defaults.amount || (appt.fee_paise ? paiseToDecimal(appt.fee_paise).replace(/\.00$/, '') : ''),
        purpose: defaults.purpose || (appt.services ? `${tx(appt.services.name, 'en')} (booking ${appt.ref})` : ''),
        locale: appt.locale === 'hi' ? 'hi' : 'en',
      }
    }
  }
  return (
    <>
      <PageHeader
        back={{ href: '/admin/payments?tab=links', label: 'Payment links' }}
        title="New payment link"
        description="Creates a secure Razorpay link (UPI, cards, netbanking, wallets) and sends it to the patient on WhatsApp, and by email when given."
      />
      <MockBanner show={isMockMode()} />
      <Card className="max-w-3xl">
        <PaymentLinkForm action={createPaymentLinkAction} defaults={defaults} />
      </Card>
    </>
  )
}
