import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { eq } from 'drizzle-orm'
import { db, appointments } from '@/lib/db'
import { Card, DetailList, PageHeader, StatusChip } from '@/components/admin/ui'
import { DeskPaymentForm } from '@/components/payments/admin/DeskPaymentForm'
import { formatDate, formatINR, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { paiseToDecimal } from '@/lib/payments/math'
import { recordDeskPaymentAction } from '../actions'
import { one } from '../_components/shared'

export const metadata: Metadata = { title: 'Record desk payment' }
export const instant = false

/** "Record payment at desk" for pay-at-clinic bookings. Link here with ?ref=<booking ref>. */
export default async function DeskPaymentPage({ searchParams }: PageProps<'/admin/payments/desk'>) {
  await requireRole('paymentsEdit')
  const sp = await searchParams
  const ref = one(sp.ref).trim().toUpperCase()
  // Owner and reception only (paymentsEdit), who see every booking.
  const appt = /^[A-Z0-9]{8}$/.test(ref)
    ? await db.query.appointments.findFirst({
        columns: { ref: true, status: true, start_at: true, fee_paise: true, payment_mode: true },
        with: { service: { columns: { name: true } }, patient: { columns: { name: true, phone: true } } },
        where: eq(appointments.ref, ref),
      })
    : undefined
  const patient = appt?.patient
  return (
    <>
      <PageHeader
        back={{ href: '/admin/payments', label: 'Payments' }}
        title="Record desk payment"
        description="For pay-later bookings paid directly (cash, UPI or bank transfer). The payment is marked paid, an invoice is issued and the receipt is sent on WhatsApp."
      />
      <div className="grid max-w-4xl gap-5">
        {appt && (
          <Card title={`Booking ${appt.ref}`}>
            <DetailList
              items={[
                ['Patient', patient ? `${patient.name} · ${formatPhone(patient.phone)}` : '—'],
                ['Service', appt.service ? tx(appt.service.name, 'en') : '—'],
                ['When', formatDate(appt.start_at, 'dateTime')],
                ['Status', <StatusChip key="s" status={appt.status} />],
                ['Fee', formatINR(appt.fee_paise)],
                ['Payment mode', appt.payment_mode === 'at_clinic' ? 'Pay later' : 'Online'],
              ]}
            />
          </Card>
        )}
        <Card>
          <DeskPaymentForm
            action={recordDeskPaymentAction}
            defaults={{ ref: appt?.ref ?? ref, amount: appt?.fee_paise ? paiseToDecimal(appt.fee_paise).replace(/\.00$/, '') : '' }}
          />
        </Card>
      </div>
    </>
  )
}
