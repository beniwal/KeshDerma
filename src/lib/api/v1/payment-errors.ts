import 'server-only'
import { PaymentError } from '@/lib/payments/data'
import { paymentErrorText } from '@/lib/payments/errors'
import { ApiError } from './http'

/** Runs a payment action, reporting PaymentError as 404 (not found) or 422 with the staff message. */
export async function paymentAction<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (!(err instanceof PaymentError)) throw err
    throw new ApiError(err.code === 'not_found' ? 404 : 422, err.code === 'not_found' ? 'not_found' : 'unprocessable', paymentErrorText(err))
  }
}
