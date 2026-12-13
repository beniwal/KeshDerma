'use server'
import { createPrivateKey } from 'node:crypto'
import { revalidatePath, updateTag } from 'next/cache'
import { and, eq, isNotNull } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { db, doctors } from '@/lib/db'
import {
  configFromInput,
  googleCalendarConfigured,
  googlePlacesConfigured,
  newVerifyToken,
  parseServiceAccountKey,
  readStoredIntegration,
  redactIntegration,
  saveIntegration,
  settingKey,
  turnstileConfigured,
  whatsappConfigured,
  type IntegrationInput,
  type IntegrationKey,
  type SecretField,
} from '@/lib/integration-settings'
import { checkServiceAccount } from '@/lib/calendar/google'
import { fetchPlaceReviews } from '@/lib/reviews/google'
import { sendWhatsAppTemplate } from '@/lib/notify/whatsapp'
import { normalizePhone } from '@/lib/phone'
import { getClinicFresh } from '@/lib/settings'
import { failure, success, str, zodFailure, type ActionState } from '@/lib/admin/action-state'

type Parsed<K extends IntegrationKey> = { ok: true; input: IntegrationInput<K> } | { ok: false; state: ActionState }

/** A secret field. Empty keeps the saved value. */
const secret = (fd: FormData, name: string) => String(fd.get(name) ?? '').trim()

function cleared<K extends IntegrationKey>(fd: FormData, fields: SecretField<K>[]): SecretField<K>[] {
  return fields.filter((f) => fd.get(`clear_${f}`) === 'on')
}

/** Saves, audits (secrets redacted) and refreshes the pages that read these settings. */
async function save<K extends IntegrationKey>(key: K, input: IntegrationInput<K>, user: Awaited<ReturnType<typeof requireRole>>) {
  const { before, after } = await saveIntegration(key, input, user.id)
  await audit(user, 'settings.update', 'settings', settingKey(key), { before: redactIntegration(key, before), after: redactIntegration(key, after) })
  // Public pages read the Turnstile site key from the settings cache.
  updateTag(TAGS.settings)
  revalidatePath('/admin', 'layout')
}

// ----------------------------------------------------------------------------- WhatsApp

const whatsappSchema = z.object({
  token: z.string().max(1000),
  phoneNumberId: z.union([z.literal(''), z.string().regex(/^\d{6,20}$/, 'The phone number ID is a long number (not the phone number itself).')]),
  appSecret: z.union([z.literal(''), z.string().regex(/^[0-9a-f]{16,64}$/i, 'The app secret is 32 letters and digits (App settings → Basic).')]),
  verifyToken: z.string().max(200).regex(/^[\w.~-]*$/, 'Use letters, digits, - _ . or ~ only.'),
  templateLang: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'A language code such as en or en_US.'),
  receptionNumber: z.string(),
})

function parseWhatsApp(fd: FormData): Parsed<'whatsapp'> {
  const parsed = whatsappSchema.safeParse({
    token: secret(fd, 'token'),
    phoneNumberId: str(fd, 'phoneNumberId').replace(/\s+/g, ''),
    appSecret: secret(fd, 'appSecret'),
    verifyToken: str(fd, 'verifyToken'),
    templateLang: str(fd, 'templateLang') || 'en',
    receptionNumber: str(fd, 'receptionNumber'),
  })
  if (!parsed.success) return { ok: false, state: zodFailure(parsed.error) }
  const v = parsed.data
  let receptionNumber = ''
  if (v.receptionNumber) {
    const phone = normalizePhone(v.receptionNumber)
    if (!phone) return { ok: false, state: failure('Please correct the highlighted fields.', { receptionNumber: 'Enter a WhatsApp number, e.g. +91 98765 43210.' }) }
    receptionNumber = phone
  }
  return {
    ok: true,
    input: { ...v, receptionNumber, verifyToken: v.verifyToken || newVerifyToken(), clear: cleared<'whatsapp'>(fd, ['token', 'appSecret']) },
  }
}

export async function saveWhatsApp(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const p = parseWhatsApp(fd)
  if (!p.ok) return p.state
  await save('whatsapp', p.input, user)
  if (!(await whatsappConfigured())) return success('Saved. WhatsApp is off until the access token and phone number ID are both set; messages are logged as “skipped”.')
  return success('WhatsApp settings saved. Use “Send test message” to check they work.')
}

/** Sends the staff_alert template with the form's values (saved or not) to the reception number. */
export async function testWhatsApp(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const p = parseWhatsApp(fd)
  if (!p.ok) return p.state
  const config = configFromInput('whatsapp', p.input, await readStoredIntegration('whatsapp'))
  if (config.unreadable.length) return failure('A saved key can no longer be read (APP_TOKEN_SECRET changed). Enter the access token and app secret again.')
  if (!(await whatsappConfigured(config))) return failure('Enter the access token and the phone number ID first.')
  const to = config.receptionNumber || (await getClinicFresh()).whatsapp
  if (!to) return failure('Enter a reception WhatsApp number to send the test to.', { receptionNumber: 'Needed for the test.' })
  const result = await sendWhatsAppTemplate(to, 'staff_alert', [`Test message from the admin, sent by ${user.email}. WhatsApp is working.`], {}, config)
  if (!result.ok) {
    const hint = /template/i.test(result.error ?? '')
      ? ' The keys work, but the staff_alert template is missing or not approved yet in this language (see docs/whatsapp-templates.md).'
      : ''
    return failure(`Sending failed: ${result.error ?? 'unknown error'}.${hint}`)
  }
  return success(`Test message sent to ${to}. These settings aren’t saved until you click Save.`)
}

// ----------------------------------------------------------------------------- Google

function parseGoogle(fd: FormData): Parsed<'google'> {
  const { privateKey, clientEmail } = parseServiceAccountKey(String(fd.get('serviceAccountKey') ?? ''))
  const typedKey = String(fd.get('serviceAccountKey') ?? '').trim()
  const fieldErrors: Record<string, string> = {}
  if (typedKey) {
    if (!privateKey) fieldErrors.serviceAccountKey = 'This isn’t a service account key. Paste the JSON key file, or the private_key value from it.'
    else {
      try {
        createPrivateKey(privateKey)
      } catch {
        fieldErrors.serviceAccountKey = 'This private key can’t be read. Paste it whole, from -----BEGIN PRIVATE KEY----- to -----END PRIVATE KEY-----.'
      }
    }
  }
  const serviceAccountEmail = (str(fd, 'serviceAccountEmail') || clientEmail || '').toLowerCase()
  if (serviceAccountEmail && !z.email().safeParse(serviceAccountEmail).success) fieldErrors.serviceAccountEmail = 'Enter the service account email (…@….iam.gserviceaccount.com).'
  if (Object.keys(fieldErrors).length) return { ok: false, state: failure('Please correct the highlighted fields.', fieldErrors) }
  return {
    ok: true,
    input: {
      placesKey: secret(fd, 'placesKey'),
      serviceAccountEmail,
      serviceAccountKey: typedKey ? privateKey : '',
      clear: cleared<'google'>(fd, ['placesKey', 'serviceAccountKey']),
    },
  }
}

export async function saveGoogle(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const p = parseGoogle(fd)
  if (!p.ok) return p.state
  await save('google', p.input, user)
  return success('Google settings saved. Use “Check connection” to test them.')
}

/** Signs in as the service account (and checks each doctor's calendar), and fetches the Place with the API key. */
export async function testGoogle(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole('settings')
  const p = parseGoogle(fd)
  if (!p.ok) return p.state
  const config = configFromInput('google', p.input, await readStoredIntegration('google'))
  if (config.unreadable.length) return failure('A saved key can no longer be read (APP_TOKEN_SECRET changed). Enter it again.')
  const lines: string[] = []
  let ok = true

  if (await googleCalendarConfigured(config)) {
    const calendarIds = (
      await db
        .select({ id: doctors.google_calendar_id })
        .from(doctors)
        .where(and(eq(doctors.active, true), isNotNull(doctors.google_calendar_id)))
    )
      .map((d) => d.id?.trim() ?? '')
      .filter(Boolean)
    const check = await checkServiceAccount(config.serviceAccountEmail, config.serviceAccountKey, calendarIds)
    if (check.error) {
      ok = false
      lines.push(`Calendar: sign-in failed (${check.error}).`)
    } else if (!calendarIds.length) {
      lines.push('Calendar: the service account works. No calendar ID is entered yet (Schedule & holidays).')
    } else {
      for (const c of check.calendars) {
        if (!c.ok) ok = false
        lines.push(c.ok ? `Calendar ${c.id}: connected.` : `Calendar ${c.id}: not reachable (${c.error}). Share it with ${config.serviceAccountEmail} (“Make changes to events”).`)
      }
    }
  } else {
    lines.push('Calendar: not set up (needs the service account email and private key).')
  }

  if (await googlePlacesConfigured(config)) {
    const placeId = (await getClinicFresh()).googlePlaceId.trim()
    if (!placeId) lines.push('Reviews: the API key is set, but there is no Google Place ID under Settings → Clinic yet.')
    else {
      try {
        const place = await fetchPlaceReviews(placeId, config.placesKey)
        lines.push(place.rating == null ? 'Reviews: the key works, but Google returned no rating (check the Place ID).' : `Reviews: connected (rating ${place.rating}).`)
      } catch (err) {
        ok = false
        lines.push(`Reviews: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  } else {
    lines.push('Reviews: not set up (needs the Places API key).')
  }

  const text = `${lines.join(' ')} These settings aren’t saved until you click Save.`
  return ok ? success(text) : failure(text)
}

// ----------------------------------------------------------------------------- Turnstile

export async function saveTurnstile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const siteKey = str(fd, 'siteKey')
  if (siteKey.length > 200 || /\s/.test(siteKey)) return failure('Please correct the highlighted fields.', { siteKey: 'Paste the site key from Cloudflare.' })
  const input: IntegrationInput<'turnstile'> = { siteKey, secretKey: secret(fd, 'secretKey'), clear: cleared<'turnstile'>(fd, ['secretKey']) }
  await save('turnstile', input, user)
  if (!(await turnstileConfigured())) return success('Saved. Spam protection is off until both the site key and the secret key are set.')
  return success('Saved. Spam protection is on for the booking, call-back and feedback forms. Submit one form on the website to check it.')
}
