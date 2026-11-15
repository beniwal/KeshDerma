import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { issueStaffSession, staffFromMfaTicket } from '@/lib/api/v1/auth'
import { mfaVerifyRequest, type MfaVerifyResponse } from '@/lib/api/v1/contract/auth'
import { checkMfaCode } from '@/lib/auth/mfa'

/** The two-factor step of sign-in (and the end of enrolment): a 6-digit code, then tokens. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(mfaVerifyRequest, body)
  const user = await staffFromMfaTicket(input.mfa_ticket)
  const result = await checkMfaCode(user, input.code)
  if (!result.ok) {
    if (result.code === 'rate_limited') throw new ApiError(429, 'rate_limited', result.error, undefined, { 'Retry-After': '900' })
    if (result.code === 'not_started') throw new ApiError(409, 'mfa_not_started', result.error)
    if (result.code === 'session_ended') throw new ApiError(401, 'mfa_ticket_invalid', result.error)
    throw new ApiError(400, 'invalid_code', result.error, { code: result.error })
  }
  const response: MfaVerifyResponse = { status: 'ok', ...(await issueStaffSession(user, 'aal2', input.device, client.version)) }
  return ok(response)
})
