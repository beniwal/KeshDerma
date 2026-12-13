import { withApi } from '@/lib/api/v1/handler'
import { ok, parse } from '@/lib/api/v1/http'
import { pushTokenRequest, type PushTokenResponse } from '@/lib/api/v1/contract/auth'
import { setPushToken } from '@/lib/auth/app-sessions'

/** Saves this phone's Expo push token for staff alerts, and which kinds of alert it wants. */
export const PUT = withApi({ auth: 'staff' }, async ({ body, session }) => {
  const input = parse(pushTokenRequest, body)
  const updated = await setPushToken(session.id, input.push_token, input.enabled, input.prefs as Record<string, boolean> | undefined)
  const response: PushTokenResponse = { push_token: updated.push_token, push_enabled: updated.push_enabled, prefs: updated.push_prefs }
  return ok(response)
})
