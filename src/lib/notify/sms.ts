import 'server-only'
import { env, integrations } from '@/lib/env'
import { logFinish, logStart } from './index'

/**
 * Sign-in codes by SMS for the patient app, through MSG91's OTP API with the clinic's
 * DLT-approved template (India requires DLT registration for every business SMS). The code is
 * never written to the messages log.
 *
 * Without keys: development prints the code in the server log ("skipped"), so sign-in can be tried
 * locally; production reports "unavailable" and the app says sign-in is not available yet.
 */
const MSG91_OTP_URL = 'https://control.msg91.com/api/v5/otp'

export type SmsResult = 'sent' | 'skipped' | 'unavailable' | 'failed'

export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const logId = await logStart({ channel: 'sms', template: 'otp', recipient: phone, payload: {} })
  if (!integrations.sms) {
    if (process.env.NODE_ENV === 'production') {
      await logFinish(logId, 'skipped', { error: 'SMS is not configured (MSG91 keys missing)' })
      return 'unavailable'
    }
    console.info(`[sms] Sign-in code for ${phone}: ${code} (not sent: SMS is not configured)`)
    await logFinish(logId, 'skipped', { error: 'SMS not configured (development)' })
    return 'skipped'
  }
  try {
    const url = new URL(MSG91_OTP_URL)
    url.searchParams.set('template_id', env.sms.msg91TemplateId!)
    url.searchParams.set('mobile', phone.replace(/^\+/, ''))
    url.searchParams.set('otp', code)
    const res = await fetch(url, {
      method: 'POST',
      headers: { authkey: env.sms.msg91AuthKey!, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(10_000),
    })
    const json = (await res.json().catch(() => ({}))) as { type?: string; message?: string; request_id?: string }
    if (!res.ok || json.type === 'error') {
      await logFinish(logId, 'failed', { error: json.message ?? `MSG91 answered ${res.status}` })
      return 'failed'
    }
    await logFinish(logId, 'sent', { providerId: json.request_id })
    return 'sent'
  } catch (err) {
    await logFinish(logId, 'failed', { error: err instanceof Error ? err.message : String(err) })
    return 'failed'
  }
}
