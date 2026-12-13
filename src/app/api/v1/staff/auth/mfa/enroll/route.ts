import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { staffFromMfaTicket } from '@/lib/api/v1/auth'
import { mfaEnrollRequest, type MfaEnrollResponse } from '@/lib/api/v1/contract/auth'
import { beginMfaEnrollment } from '@/lib/auth/mfa'

/** Two-factor setup during sign-in: a new secret for the authenticator app. Then call mfa/verify. */
export const POST = withApi({ auth: 'none' }, async ({ body }) => {
  const input = parse(mfaEnrollRequest, body)
  const user = await staffFromMfaTicket(input.mfa_ticket)
  const result = await beginMfaEnrollment(user)
  if (!result.ok) throw new ApiError(409, 'already_enrolled', result.error)
  const response: MfaEnrollResponse = { secret: result.secret, otpauth_uri: result.uri }
  return ok(response)
})
