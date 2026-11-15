import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { paymentAction } from '@/lib/api/v1/payment-errors'
import type { MessageResponse } from '@/lib/api/v1/contract/staff'
import { cancelPaymentLinkFor } from '@/lib/payments/links'

/** Cancels an unpaid payment link at Razorpay. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'paymentsEdit' }, async ({ staff, params }) => {
  await paymentAction(() => cancelPaymentLinkFor(params.id, staff))
  const response: MessageResponse = { message: 'Payment link cancelled.' }
  return ok(response)
})
