import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { issueStaffSession } from '@/lib/api/v1/auth'
import { signMfaTicket } from '@/lib/api/v1/tokens'
import { staffLoginRequest, type StaffLoginResponse } from '@/lib/api/v1/contract/auth'
import { verifyStaffPassword } from '@/lib/auth/sign-in'
import { loadStaff, needsMfa } from '@/lib/auth/staff-core'

/** Admin app sign-in: tokens, or a ticket for the two-factor step. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(staffLoginRequest, body)
  const result = await verifyStaffPassword(input.email, input.password, client.ip, 'app')
  if (!result.ok) {
    if (result.code === 'rate_limited') throw new ApiError(429, 'rate_limited', result.message, undefined, { 'Retry-After': '900' })
    throw new ApiError(result.code === 'no_access' ? 403 : 401, result.code, result.message)
  }

  const user = await loadStaff(result.userId, { aal: 'aal1', issuedAt: Math.floor(Date.now() / 1000) })
  if (!user) throw new ApiError(403, 'no_access', 'This account does not have admin access.')
  const mfa = await needsMfa(user)
  const response: StaffLoginResponse = mfa
    ? { status: mfa === 'verify' ? 'mfa_required' : 'mfa_enroll_required', mfa_ticket: await signMfaTicket(user.id) }
    : { status: 'ok', ...(await issueStaffSession(user, 'aal1', input.device, client.version)) }
  return ok(response)
})
