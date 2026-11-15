import { errorMessage } from '@/lib/db/errors'
import { isCronAuthorized, unauthorized } from '@/lib/booking/cron'
import { checkPushReceipts } from '@/lib/notify/push'

/**
 * Marks app push notifications delivered or failed from Expo's receipts, and forgets tokens of
 * phones that uninstalled the app. The built-in scheduler calls this every 15 minutes.
 * Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  if (!isCronAuthorized(request)) return unauthorized()
  try {
    const updated = await checkPushReceipts()
    return Response.json({ ok: true, updated }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[cron:push-receipts]', errorMessage(e))
    return Response.json({ ok: false, error: 'failed' }, { status: 500 })
  }
}

export const GET = POST
