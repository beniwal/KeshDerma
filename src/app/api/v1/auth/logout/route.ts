import { withApi } from '@/lib/api/v1/handler'
import { ok, parse } from '@/lib/api/v1/http'
import { logoutRequest } from '@/lib/api/v1/contract/auth'
import { revokeByRefreshToken } from '@/lib/auth/app-sessions'

/** Signs this install out. Takes the refresh token, so it works even after the access token expired. */
export const POST = withApi({ auth: 'none' }, async ({ body }) => {
  const input = parse(logoutRequest, body)
  await revokeByRefreshToken(input.refresh_token, 'logout')
  return ok({ signed_out: true })
})
