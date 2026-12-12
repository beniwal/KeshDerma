import { and, eq, isNull } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { issuePatientSession } from '@/lib/api/v1/auth'
import { signRegistrationTicket } from '@/lib/api/v1/tokens'
import { otpVerifyRequest, type OtpVerifyResponse } from '@/lib/api/v1/contract/patient'
import { verifyOtp } from '@/lib/patients/otp'
import { normalizePhone } from '@/lib/phone'
import { db, patients } from '@/lib/db'

/** Checks the code. A known number is signed in; a new one gets a ticket to sign up. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(otpVerifyRequest, body)
  const phone = normalizePhone(input.phone)
  if (!phone) throw new ApiError(400, 'validation_failed', 'Enter a valid mobile number.', { phone: 'Enter a 10-digit mobile number.' })
  const res = await verifyOtp(phone, input.code, { ip: client.ip })
  if (!res.ok) {
    if (res.code === 'rate_limited') throw new ApiError(429, 'rate_limited', 'Too many tries. Please wait and try again.', undefined, { 'Retry-After': '3600' })
    if (res.code === 'code_expired') throw new ApiError(400, 'code_expired', 'That code has expired. Ask for a new one.', { code: 'Expired' })
    throw new ApiError(400, 'invalid_code', 'That code is not right. Check the SMS and try again.', { code: 'Not right' })
  }
  const [patient] = await db.select().from(patients).where(and(eq(patients.phone, phone), isNull(patients.deleted_at))).limit(1)
  const response: OtpVerifyResponse = patient
    ? { status: 'ok', ...(await issuePatientSession(patient, input.device, client.version)) }
    : { status: 'register', registration_ticket: await signRegistrationTicket(phone) }
  return ok(response)
})
