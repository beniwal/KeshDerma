import { withApi } from '@/lib/api/v1/handler'
import { ok } from '@/lib/api/v1/http'
import { paymentAction } from '@/lib/api/v1/payment-errors'
import type { MessageResponse } from '@/lib/api/v1/contract/staff'
import { resendPaymentLink } from '@/lib/payments/links'

/** Sends an unpaid payment link to the patient again. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'paymentsEdit' }, async ({ staff, params }) => {
  await paymentAction(() => resendPaymentLink(params.id, staff))
  const response: MessageResponse = { message: 'Payment link sent again.' }
  return ok(response)
})
