import { withApi } from '@/lib/api/v1/handler'
import { ok, parse } from '@/lib/api/v1/http'
import { paymentAction } from '@/lib/api/v1/payment-errors'
import { deskPaymentRequest, type PaymentCreatedResponse } from '@/lib/api/v1/contract/staff'
import { recordDeskPayment } from '@/lib/payments/desk'

/** Cash, UPI or card taken at the desk against a booking reference. */
export const POST = withApi({ auth: 'staff', permission: 'paymentsEdit', idempotent: true }, async ({ staff, body }) => {
  const input = parse(deskPaymentRequest, body)
  const row = await paymentAction(() => recordDeskPayment({ ref: input.ref, amountPaise: input.amount_paise, method: input.method, note: input.note || null }, staff))
  const response: PaymentCreatedResponse = { payment_id: row.id }
  return ok(response, 201)
})
