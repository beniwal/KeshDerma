import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth/staff'

export const instant = false

/** /admin/payments/links is the "Payment links" tab of the payments page. */
export default async function PaymentLinksIndex() {
  await requireRole('payments')
  redirect('/admin/payments?tab=links')
}
