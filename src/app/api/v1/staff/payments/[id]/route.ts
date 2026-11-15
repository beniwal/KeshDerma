import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { paymentDetailView } from '@/lib/api/v1/staff-views'
import { getPaymentDetail } from '@/lib/payments/admin'
import { can } from '@/lib/auth/staff-core'

/** One payment with refunds, invoices and (for the owner) Razorpay events. */
export const GET = withApi<{ id: string }>({ auth: 'staff', permission: 'payments' }, async ({ staff, params }) => {
  const detail = /^[0-9a-f-]{36}$/i.test(params.id) ? await getPaymentDetail(staff, params.id) : null
  if (!detail) throw new ApiError(404, 'not_found', 'Payment not found.')
  return ok(paymentDetailView(detail, { canEdit: can(staff, 'paymentsEdit') }))
})
