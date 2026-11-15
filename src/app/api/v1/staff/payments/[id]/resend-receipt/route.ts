import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import { paymentAction } from '@/lib/api/v1/payment-errors'
import type { MessageResponse } from '@/lib/api/v1/contract/staff'
import { createInvoiceForPayment } from '@/lib/invoices'
import { resendPaymentReceipt } from '@/lib/payments/notifications'
import { audit } from '@/lib/audit'

/** Issues the invoice if needed and sends the receipt to the patient again. */
export const POST = withApi<{ id: string }>({ auth: 'staff', permission: 'paymentsEdit' }, async ({ staff, params }) => {
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw new ApiError(404, 'not_found', 'Payment not found.')
  const sent = await paymentAction(async () => {
    await createInvoiceForPayment(params.id)
    return resendPaymentReceipt(params.id)
  })
  await audit(staff, 'invoice.resend', 'payment', params.id, { after: { sent, via: 'app' } })
  if (!sent) throw new ApiError(422, 'unprocessable', 'No patient contact on this payment.')
  const response: MessageResponse = { message: 'Receipt sent.' }
  return ok(response)
})
