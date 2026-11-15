import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { otpRequest, type OtpRequestResponse } from '@/lib/api/v1/contract/patient'
import { requestOtp } from '@/lib/patients/otp'
import { normalizePhone } from '@/lib/phone'

/** Sends a sign-in code by SMS to an Indian mobile number. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(otpRequest, body)
  const phone = normalizePhone(input.phone)
  if (!phone) throw new ApiError(400, 'validation_failed', 'Enter a valid mobile number.', { phone: 'Enter a 10-digit mobile number.' })
  const res = await requestOtp(phone, { ip: client.ip, installId: client.installId })
  if (!res.ok) {
    if (res.code === 'unsupported_number') throw new ApiError(422, 'unsupported_number', 'Sign-in works with Indian mobile numbers only.', { phone: 'Use an Indian mobile number.' })
    if (res.code === 'rate_limited') throw new ApiError(429, 'rate_limited', 'Too many codes requested. Please wait and try again.', undefined, { 'Retry-After': String(res.retryAfter ?? 60) })
    throw new ApiError(503, 'otp_unavailable', 'Sign-in by SMS is not available right now. Please call the clinic to book.')
  }
  const response: OtpRequestResponse = { expires_in: res.expiresIn, resend_after: res.resendAfter }
  return ok(response)
})
