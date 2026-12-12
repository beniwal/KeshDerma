/**
 * WhatsApp, Google and Turnstile settings saved in Admin → Settings → Integrations
 * (src/lib/integration-settings.ts):
 *  - secrets are stored encrypted, per integration, and read back only with the same APP_TOKEN_SECRET
 *  - an empty secret keeps the saved one (or, on the first save, the environment value); "remove" clears it
 *  - with nothing saved, the environment variables are used
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { settings } from '@/lib/db/schema'
import { decryptSecret, encryptSecret } from '@/lib/email-settings'
import {
  buildStoredIntegration,
  configFromInput,
  getIntegrationConfig,
  parseServiceAccountKey,
  readStoredIntegration,
  receptionWhatsapp,
  redactIntegration,
  saveIntegration,
  secretStatus,
  settingKey,
  turnstileConfigured,
  whatsappConfigured,
  whatsappTemplateLang,
  type IntegrationInput,
} from '@/lib/integration-settings'
import { openSecret, sealSecret } from '@/lib/security/secret-box'
import { createTestDb } from '../support/db'

const db = await createTestDb()

const wa = (over: Partial<IntegrationInput<'whatsapp'>> = {}): IntegrationInput<'whatsapp'> => ({
  token: 'EAAG-token',
  phoneNumberId: '123456789012345',
  appSecret: '0123456789abcdef0123456789abcdef',
  verifyToken: 'verify-me',
  templateLang: 'en_US',
  receptionNumber: '+919876543210',
  ...over,
})

const rawRow = async (key: 'whatsapp' | 'google' | 'turnstile') =>
  (await db.select({ value: settings.value }).from(settings).where(eq(settings.key, settingKey(key))))[0]?.value as Record<string, unknown> | undefined

describe('secret box', () => {
  it('keeps the email password readable (same key derivation as before)', () => {
    const token = encryptSecret('smtp pass', 's')
    expect(openSecret(token, 'settings.email.password', 's')).toBe('smtp pass')
    expect(decryptSecret(sealSecret('smtp pass', 'settings.email.password', 's'), 's')).toBe('smtp pass')
  })

  it('does not open a value sealed for another purpose', () => {
    const token = sealSecret('key', 'settings.integration.whatsapp', 's')
    expect(openSecret(token, 'settings.integration.google', 's')).toBeNull()
  })
})

describe('integration settings', () => {
  it('falls back to the environment while nothing is saved', async () => {
    expect(await readStoredIntegration('whatsapp', db)).toBeNull()
    expect((await getIntegrationConfig('whatsapp', db)).source).toBe('env')
  })

  it('saves secrets encrypted and reads them back for sending', async () => {
    await saveIntegration('whatsapp', wa(), null, db)
    const raw = JSON.stringify(await rawRow('whatsapp'))
    expect(raw).not.toContain('EAAG-token')
    expect(raw).not.toContain('0123456789abcdef')
    const c = await getIntegrationConfig('whatsapp', db)
    expect(c).toMatchObject({ source: 'admin', token: 'EAAG-token', phoneNumberId: '123456789012345', appSecret: '0123456789abcdef0123456789abcdef', unreadable: [] })
    expect(await whatsappConfigured(c)).toBe(true)
    expect(await whatsappTemplateLang(c)).toBe('en_US')
    expect(await receptionWhatsapp(c)).toBe('+919876543210')
    expect(await secretStatus('whatsapp', db)).toEqual({ token: 'saved', appSecret: 'saved' })
  })

  it('keeps a saved secret when the field is left empty, and clears it on request', async () => {
    await saveIntegration('whatsapp', wa({ token: 'first-token' }), null, db)
    await saveIntegration('whatsapp', wa({ token: '', phoneNumberId: '999999999999' }), null, db)
    expect(await getIntegrationConfig('whatsapp', db)).toMatchObject({ token: 'first-token', phoneNumberId: '999999999999' })

    await saveIntegration('whatsapp', wa({ token: '', clear: ['token'] }), null, db)
    const c = await getIntegrationConfig('whatsapp', db)
    expect(c.token).toBe('')
    expect(await whatsappConfigured(c)).toBe(false)
    expect(await receptionWhatsapp(await getIntegrationConfig('whatsapp', db))).toBe('+919876543210')
    await saveIntegration('whatsapp', wa({ receptionNumber: '' }), null, db)
    expect(await receptionWhatsapp(await getIntegrationConfig('whatsapp', db))).toBeNull()
  })

  it('on the first save, an empty secret keeps the environment value already in use', () => {
    const fromEnv = { token: 'env-token', phoneNumberId: '1', verifyToken: 'v', appSecret: '', templateLang: 'en', receptionNumber: '' }
    const first = buildStoredIntegration('whatsapp', wa({ token: '', appSecret: '' }), null, fromEnv)
    expect(openSecret(first.token!, 'settings.integration.whatsapp')).toBe('env-token')
    expect(first.appSecret).toBeNull()
    // Once something is saved, the environment is no longer consulted.
    const cleared = buildStoredIntegration('whatsapp', wa({ token: '', clear: ['token'] }), null, fromEnv)
    expect(buildStoredIntegration('whatsapp', wa({ token: '' }), cleared, fromEnv).token).toBeNull()
  })

  it('treats a secret encrypted with another APP_TOKEN_SECRET as unreadable, and stops sending', async () => {
    await saveIntegration('whatsapp', wa(), null, db)
    await db
      .update(settings)
      .set({ value: { ...(await rawRow('whatsapp')), token: sealSecret('x', 'settings.integration.whatsapp', 'an-old-secret') } })
      .where(eq(settings.key, settingKey('whatsapp')))
    const c = await getIntegrationConfig('whatsapp', db)
    expect(c.unreadable).toEqual(['token'])
    expect(await whatsappConfigured(c)).toBe(false)
    expect((await secretStatus('whatsapp', db)).token).toBe('unreadable')
  })

  it('builds a test config from the form without saving it', async () => {
    await saveIntegration('whatsapp', wa({ token: 'saved-token' }), null, db)
    const c = configFromInput('whatsapp', wa({ token: '', phoneNumberId: '555555555555' }), await readStoredIntegration('whatsapp', db))
    expect(c).toMatchObject({ token: 'saved-token', phoneNumberId: '555555555555' })
    expect((await readStoredIntegration('whatsapp', db))?.phoneNumberId).toBe('123456789012345')
  })

  it('needs both Turnstile keys before forms are checked', async () => {
    await saveIntegration('turnstile', { siteKey: '', secretKey: 'secret' }, null, db)
    expect(await turnstileConfigured(await getIntegrationConfig('turnstile', db))).toBe(false)
    await saveIntegration('turnstile', { siteKey: '0x4AAA', secretKey: '' }, null, db)
    expect(await turnstileConfigured(await getIntegrationConfig('turnstile', db))).toBe(true)
    await saveIntegration('turnstile', { siteKey: '0x4AAA', secretKey: '', clear: ['secretKey'] }, null, db)
    expect(await turnstileConfigured(await getIntegrationConfig('turnstile', db))).toBe(false)
  })

  it('never puts secrets in the audit log', async () => {
    const { after } = await saveIntegration('google', { placesKey: 'AIza-secret', serviceAccountEmail: 'sa@p.iam.gserviceaccount.com', serviceAccountKey: '' }, null, db)
    const redacted = redactIntegration('google', after)
    expect(JSON.stringify(redacted)).not.toMatch(/AIza-secret|v1\./)
    expect(redacted).toMatchObject({ placesKey: '(set)', serviceAccountKey: null, serviceAccountEmail: 'sa@p.iam.gserviceaccount.com' })
  })
})

describe('service account key input', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n'

  it('accepts the whole JSON key file', () => {
    const json = JSON.stringify({ type: 'service_account', client_email: 'sa@p.iam.gserviceaccount.com', private_key: pem })
    expect(parseServiceAccountKey(json)).toEqual({ privateKey: pem.trim(), clientEmail: 'sa@p.iam.gserviceaccount.com' })
  })

  it('accepts the key with \\n written out', () => {
    expect(parseServiceAccountKey('-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----').privateKey).toBe(pem.trim())
  })

  it('returns no key for broken JSON', () => {
    expect(parseServiceAccountKey('{ not json').privateKey).toBe('')
  })
})
