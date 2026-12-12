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

const db = createTestDb()

const wa = (over: Partial<IntegrationInput<'whatsapp'>> = {}): IntegrationInput<'whatsapp'> => ({
  token: 'EAAG-token',
  phoneNumberId: '123456789012345',
  appSecret: '0123456789abcdef0123456789abcdef',
  verifyToken: 'verify-me',
  templateLang: 'en_US',
  receptionNumber: '+919876543210',
  ...over,
})

const rawRow = (key: 'whatsapp' | 'google' | 'turnstile') =>
  db.select({ value: settings.value }).from(settings).where(eq(settings.key, settingKey(key))).get()?.value as Record<string, unknown> | undefined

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
  it('falls back to the environment while nothing is saved', () => {
    expect(readStoredIntegration('whatsapp', db)).toBeNull()
    expect(getIntegrationConfig('whatsapp', db).source).toBe('env')
  })

  it('saves secrets encrypted and reads them back for sending', () => {
    saveIntegration('whatsapp', wa(), null, db)
    const raw = JSON.stringify(rawRow('whatsapp'))
    expect(raw).not.toContain('EAAG-token')
    expect(raw).not.toContain('0123456789abcdef')
    const c = getIntegrationConfig('whatsapp', db)
    expect(c).toMatchObject({ source: 'admin', token: 'EAAG-token', phoneNumberId: '123456789012345', appSecret: '0123456789abcdef0123456789abcdef', unreadable: [] })
    expect(whatsappConfigured(c)).toBe(true)
    expect(whatsappTemplateLang(c)).toBe('en_US')
    expect(receptionWhatsapp(c)).toBe('+919876543210')
    expect(secretStatus('whatsapp', db)).toEqual({ token: 'saved', appSecret: 'saved' })
  })

  it('keeps a saved secret when the field is left empty, and clears it on request', () => {
    saveIntegration('whatsapp', wa({ token: 'first-token' }), null, db)
    saveIntegration('whatsapp', wa({ token: '', phoneNumberId: '999999999999' }), null, db)
    expect(getIntegrationConfig('whatsapp', db)).toMatchObject({ token: 'first-token', phoneNumberId: '999999999999' })

    saveIntegration('whatsapp', wa({ token: '', clear: ['token'] }), null, db)
    const c = getIntegrationConfig('whatsapp', db)
    expect(c.token).toBe('')
    expect(whatsappConfigured(c)).toBe(false)
    expect(receptionWhatsapp(getIntegrationConfig('whatsapp', db))).toBe('+919876543210')
    saveIntegration('whatsapp', wa({ receptionNumber: '' }), null, db)
    expect(receptionWhatsapp(getIntegrationConfig('whatsapp', db))).toBeNull()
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

  it('treats a secret encrypted with another APP_TOKEN_SECRET as unreadable, and stops sending', () => {
    saveIntegration('whatsapp', wa(), null, db)
    db.update(settings)
      .set({ value: { ...rawRow('whatsapp'), token: sealSecret('x', 'settings.integration.whatsapp', 'an-old-secret') } })
      .where(eq(settings.key, settingKey('whatsapp')))
      .run()
    const c = getIntegrationConfig('whatsapp', db)
    expect(c.unreadable).toEqual(['token'])
    expect(whatsappConfigured(c)).toBe(false)
    expect(secretStatus('whatsapp', db).token).toBe('unreadable')
  })

  it('builds a test config from the form without saving it', () => {
    saveIntegration('whatsapp', wa({ token: 'saved-token' }), null, db)
    const c = configFromInput('whatsapp', wa({ token: '', phoneNumberId: '555555555555' }), readStoredIntegration('whatsapp', db))
    expect(c).toMatchObject({ token: 'saved-token', phoneNumberId: '555555555555' })
    expect(readStoredIntegration('whatsapp', db)?.phoneNumberId).toBe('123456789012345')
  })

  it('needs both Turnstile keys before forms are checked', () => {
    saveIntegration('turnstile', { siteKey: '', secretKey: 'secret' }, null, db)
    expect(turnstileConfigured(getIntegrationConfig('turnstile', db))).toBe(false)
    saveIntegration('turnstile', { siteKey: '0x4AAA', secretKey: '' }, null, db)
    expect(turnstileConfigured(getIntegrationConfig('turnstile', db))).toBe(true)
    saveIntegration('turnstile', { siteKey: '0x4AAA', secretKey: '', clear: ['secretKey'] }, null, db)
    expect(turnstileConfigured(getIntegrationConfig('turnstile', db))).toBe(false)
  })

  it('never puts secrets in the audit log', () => {
    const { after } = saveIntegration('google', { placesKey: 'AIza-secret', serviceAccountEmail: 'sa@p.iam.gserviceaccount.com', serviceAccountKey: '' }, null, db)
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
