import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { tokenPair } from '@/lib/api/v1/tokens'
import { refreshRequest, type RefreshResponse } from '@/lib/api/v1/contract/auth'
import { refreshAppSession } from '@/lib/auth/app-sessions'

const MESSAGES = {
  invalid_refresh: 'You have been signed out. Sign in again.',
  refresh_reused: 'For your security you have been signed out. Sign in again.',
  session_expired: 'Your session has expired. Sign in again.',
  session_revoked: 'You have been signed out. Sign in again.',
} as const

/** Swaps the refresh token for new tokens (staff and patients). Keep the new refresh token; the old one stops working. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(refreshRequest, body)
  const result = await refreshAppSession(input.refresh_token, client.version)
  if (!result.ok) throw new ApiError(401, result.code, MESSAGES[result.code])
  const response: RefreshResponse = { tokens: await tokenPair(result.session, result.refreshToken) }
  return ok(response)
})
