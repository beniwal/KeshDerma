import type { NextRequest } from 'next/server'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { csvResponse, listPayments, parsePaymentFilters, toCsv } from '@/lib/payments/admin'
import { paiseToDecimal } from '@/lib/payments/math'
import { istToday } from '@/lib/time'

/** payments.csv with the same filters as the Payments tab (amounts in rupees, times in IST). */
export async function GET(request: NextRequest) {
  const user = await requireRole('payments')
  const filters = parsePaymentFilters(Object.fromEntries(request.nextUrl.searchParams))
  const ist = (v: string | null) => (v ? new Date(new Date(v).getTime() + 330 * 60_000).toISOString().slice(0, 19).replace('T', ' ') : '')
  const rows: (string | number | null)[][] = [
    ['created_ist', 'paid_ist', 'status', 'amount_inr', 'refunded_inr', 'net_inr', 'method', 'provider', 'purpose', 'booking_ref', 'patient', 'phone', 'razorpay_order_id', 'razorpay_payment_id', 'razorpay_payment_link_id', 'attempts', 'payment_id'],
  ]
  for (let page = 1; page <= 50; page++) {
    const { rows: batch } = await listPayments(filters, page, 1000)
    for (const r of batch) {
      const patient = r.patients as unknown as { name: string; phone: string } | null
      const appt = r.appointments as unknown as { ref: string } | null
      rows.push([
        ist(r.created_at),
        ist(r.paid_at),
        r.status,
        paiseToDecimal(r.amount_paise),
        paiseToDecimal(r.refunded_paise),
        paiseToDecimal(['captured', 'partially_refunded', 'refunded'].includes(r.status) ? r.amount_paise - r.refunded_paise : 0),
        r.method,
        r.provider,
        r.purpose,
        appt?.ref ?? '',
        patient?.name ?? '',
        patient?.phone ?? '',
        r.razorpay_order_id,
        r.razorpay_payment_id,
        r.razorpay_payment_link_id,
        r.attempts,
        r.id,
      ])
    }
    if (batch.length < 1000) break
  }
  await audit(user, 'payments.export', 'payment', null, { after: { rows: rows.length - 1, filters } })
  return csvResponse(`payments-${filters.from ?? 'all'}-${filters.to ?? istToday()}.csv`, toCsv(rows))
}
