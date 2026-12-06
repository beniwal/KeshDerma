/**
 * Email (SMTP) settings saved in Admin → Settings → Email (src/lib/email-settings.ts):
 *  - the password is stored encrypted and read back only with the same APP_TOKEN_SECRET
 *  - an empty password keeps the saved one; "remove" clears it
 *  - with nothing saved, the SMTP_* environment variables are used
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { settings } from '@/lib/db/schema'
import {
  EMAIL_SETTING_KEY,
  buildStoredEmailSettings,
  configFromInput,
  decryptSecret,
  emailConfigured,
  encryptSecret,
  getEmailConfig,
  readStoredEmailSettings,
  receptionEmail,
  redactEmailSettings,
  saveEmailSettings,
  type EmailSettingsInput,
} from '@/lib/email-settings'
import { createTestDb } from '../support/db'

const db = createTestDb()

const input = (over: Partial<EmailSettingsInput> = {}): EmailSettingsInput => ({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  user: 'clinic@gmail.com',
  password: 'abcdefghijklmnop',
  fromName: 'KeshDerma Clinic',
  fromAddress: '',
  receptionEmail: 'reception@example.com',
  ...over,
})

const rawRow = () => db.select({ value: settings.value }).from(settings).where(eq(settings.key, EMAIL_SETTING_KEY)).get()?.value as Record<string, unknown> | undefined

describe('secret encryption', () => {
  it('round-trips, and fails closed with another secret or a damaged value', () => {
    const token = encryptSecret('app password', 'secret-a')
    expect(token).not.toContain('app password')
    expect(decryptSecret(token, 'secret-a')).toBe('app password')
    expect(decryptSecret(token, 'secret-b')).toBeNull()
    expect(decryptSecret(token.slice(0, -2) + 'xx', 'secret-a')).toBeNull()
    expect(decryptSecret('not-a-token', 'secret-a')).toBeNull()
  })

  it('uses a fresh IV each time', () => {
    expect(encryptSecret('same', 's')).not.toBe(encryptSecret('same', 's'))
  })
})

describe('email settings', () => {
  it('falls back to the environment while nothing is saved', () => {
    expect(readStoredEmailSettings(db)).toBeNull()
    expect(getEmailConfig(db).source).toBe('env')
  })

  it('saves the password encrypted and reads it back for sending', () => {
    saveEmailSettings(input({ password: 'abcd efgh ijkl mnop' }), null, db)
    expect(JSON.stringify(rawRow())).not.toContain('abcd')
    const c = getEmailConfig(db)
    expect(c).toMatchObject({
      source: 'admin',
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      user: 'clinic@gmail.com',
      // Gmail app passwords are shown with spaces; they aren't part of it.
      password: 'abcdefghijklmnop',
      from: '"KeshDerma Clinic" <clinic@gmail.com>',
      passwordUnreadable: false,
    })
    expect(emailConfigured(c)).toBe(true)
    expect(receptionEmail(db)).toBe('reception@example.com')
  })

  it('keeps the saved password when the field is left empty, and clears it on request', () => {
    saveEmailSettings(input({ password: 'first-password' }), null, db)
    saveEmailSettings(input({ password: '', fromAddress: 'desk@gmail.com' }), null, db)
    expect(getEmailConfig(db).password).toBe('first-password')
    expect(getEmailConfig(db).from).toBe('"KeshDerma Clinic" <desk@gmail.com>')

    saveEmailSettings(input({ password: '', clearPassword: true }), null, db)
    expect(readStoredEmailSettings(db)?.password).toBeNull()
    expect(getEmailConfig(db).password).toBe('')
  })

  it('on the first save, an empty password keeps the SMTP_PASSWORD already in use', () => {
    expect(buildStoredEmailSettings(input({ password: '' }), null, 'from-env').password).not.toBeNull()
    expect(decryptSecret(buildStoredEmailSettings(input({ password: '' }), null, 'from-env').password!)).toBe('from-env')
    // Once something is saved, the environment is no longer consulted.
    const current = buildStoredEmailSettings(input({ password: '', clearPassword: true }), null, 'from-env')
    expect(buildStoredEmailSettings(input({ password: '' }), current, 'from-env').password).toBeNull()
  })

  it('keeps spaces in passwords for other servers', () => {
    saveEmailSettings(input({ host: 'mail.example.in', password: ' with spaces ' }), null, db)
    expect(getEmailConfig(db).password).toBe(' with spaces ')
  })

  it('treats a password encrypted with another secret as unreadable, and stops sending', () => {
    saveEmailSettings(input(), null, db)
    db.update(settings)
      .set({ value: { ...rawRow(), password: encryptSecret('x', 'an-old-secret') } })
      .where(eq(settings.key, EMAIL_SETTING_KEY))
      .run()
    const c = getEmailConfig(db)
    expect(c.passwordUnreadable).toBe(true)
    expect(emailConfigured(c)).toBe(false)
  })

  it('turns email off with no server', () => {
    saveEmailSettings(input({ host: '' }), null, db)
    expect(emailConfigured(getEmailConfig(db))).toBe(false)
  })

  it('builds a test config from the form without saving it', () => {
    saveEmailSettings(input({ password: 'saved-password' }), null, db)
    const c = configFromInput(input({ host: 'smtp.example.in', password: '' }), readStoredEmailSettings(db))
    expect(c).toMatchObject({ host: 'smtp.example.in', password: 'saved-password' })
    expect(readStoredEmailSettings(db)?.host).toBe('smtp.gmail.com')
  })

  it('never puts the password in the audit log', () => {
    const { after } = saveEmailSettings(input({ password: 'secret-pass' }), null, db)
    expect(JSON.stringify(redactEmailSettings(after))).not.toMatch(/secret-pass|v1\./)
    expect(redactEmailSettings(after)).toMatchObject({ password: '(set)' })
  })
})
