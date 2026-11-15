import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { paymentAction } from '@/lib/api/v1/payment-errors'
import { paymentLinkRequest, type PaymentCreatedResponse } from '@/lib/api/v1/contract/staff'
import { createPaymentLinkFor } from '@/lib/payments/links'
import { normalizePhone } from '@/lib/phone'

/** Creates a Razorpay payment link and sends it to the patient on WhatsApp (and email when given). */
export const POST = withApi({ auth: 'staff', permission: 'paymentsEdit', idempotent: true }, async ({ staff, body }) => {
  const input = parse(paymentLinkRequest, body)
  const phone = normalizePhone(input.phone)
  if (!phone) throw new ApiError(400, 'validation_failed', 'Enter a valid mobile number.', { phone: 'Enter a valid mobile number, e.g. 98765 43210' })
  const res = await paymentAction(() =>
    createPaymentLinkFor(
      {
        name: input.name,
        phone,
        email: input.email || null,
        amountPaise: input.amount_paise,
        purpose: input.purpose,
        appointmentRef: input.ref ? input.ref.toUpperCase() : null,
        expiryDays: input.expiry_days,
        locale: input.locale,
      },
      staff,
    ),
  )
  const response: PaymentCreatedResponse = { payment_id: res.paymentId }
  return ok(response, 201)
})
