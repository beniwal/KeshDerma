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

const db = await createTestDb()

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

const rawRow = async () =>
  (await db.select({ value: settings.value }).from(settings).where(eq(settings.key, EMAIL_SETTING_KEY)))[0]?.value as Record<string, unknown> | undefined

describe('secret encryption', () => {
  it('round-trips, and fails closed with another secret or a damaged value', () => {
    const token = encryptSecret('app password', 'secret-a')
    expect(token).not.toContain('app password')
    expect(decryptSecret(token, 'secret-a')).toBe('app password')
    expect(decryptSecret(token, 'secret-b')).toBeNull()
    // Always a different last character (a fixed "xx" was occasionally already there).
    const damaged = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
    expect(decryptSecret(damaged, 'secret-a')).toBeNull()
    expect(decryptSecret('not-a-token', 'secret-a')).toBeNull()
  })

  it('uses a fresh IV each time', () => {
    expect(encryptSecret('same', 's')).not.toBe(encryptSecret('same', 's'))
  })
})

describe('email settings', () => {
  it('falls back to the environment while nothing is saved', async () => {
    expect(await readStoredEmailSettings(db)).toBeNull()
    expect((await getEmailConfig(db)).source).toBe('env')
  })

  it('saves the password encrypted and reads it back for sending', async () => {
    await saveEmailSettings(input({ password: 'abcd efgh ijkl mnop' }), null, db)
    expect(JSON.stringify(await rawRow())).not.toContain('abcd')
    const c = await getEmailConfig(db)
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
    expect(await emailConfigured(c)).toBe(true)
    expect(await receptionEmail(db)).toBe('reception@example.com')
  })

  it('keeps the saved password when the field is left empty, and clears it on request', async () => {
    await saveEmailSettings(input({ password: 'first-password' }), null, db)
    await saveEmailSettings(input({ password: '', fromAddress: 'desk@gmail.com' }), null, db)
    expect((await getEmailConfig(db)).password).toBe('first-password')
    expect((await getEmailConfig(db)).from).toBe('"KeshDerma Clinic" <desk@gmail.com>')

    await saveEmailSettings(input({ password: '', clearPassword: true }), null, db)
    expect((await readStoredEmailSettings(db))?.password).toBeNull()
    expect((await getEmailConfig(db)).password).toBe('')
  })

  it('on the first save, an empty password keeps the SMTP_PASSWORD already in use', () => {
    expect(buildStoredEmailSettings(input({ password: '' }), null, 'from-env').password).not.toBeNull()
    expect(decryptSecret(buildStoredEmailSettings(input({ password: '' }), null, 'from-env').password!)).toBe('from-env')
    // Once something is saved, the environment is no longer consulted.
    const current = buildStoredEmailSettings(input({ password: '', clearPassword: true }), null, 'from-env')
    expect(buildStoredEmailSettings(input({ password: '' }), current, 'from-env').password).toBeNull()
  })

  it('keeps spaces in passwords for other servers', async () => {
    await saveEmailSettings(input({ host: 'mail.example.in', password: ' with spaces ' }), null, db)
    expect((await getEmailConfig(db)).password).toBe(' with spaces ')
  })

  it('treats a password encrypted with another secret as unreadable, and stops sending', async () => {
    await saveEmailSettings(input(), null, db)
    await db
      .update(settings)
      .set({ value: { ...(await rawRow()), password: encryptSecret('x', 'an-old-secret') } })
      .where(eq(settings.key, EMAIL_SETTING_KEY))
    const c = await getEmailConfig(db)
    expect(c.passwordUnreadable).toBe(true)
    expect(await emailConfigured(c)).toBe(false)
  })

  it('turns email off with no server', async () => {
    await saveEmailSettings(input({ host: '' }), null, db)
    expect(await emailConfigured(await getEmailConfig(db))).toBe(false)
  })

  it('builds a test config from the form without saving it', async () => {
    await saveEmailSettings(input({ password: 'saved-password' }), null, db)
    const c = configFromInput(input({ host: 'smtp.example.in', password: '' }), await readStoredEmailSettings(db))
    expect(c).toMatchObject({ host: 'smtp.example.in', password: 'saved-password' })
    expect((await readStoredEmailSettings(db))?.host).toBe('smtp.gmail.com')
  })

  it('never puts the password in the audit log', async () => {
    const { after } = await saveEmailSettings(input({ password: 'secret-pass' }), null, db)
    expect(JSON.stringify(redactEmailSettings(after))).not.toMatch(/secret-pass|v1\./)
    expect(redactEmailSettings(after)).toMatchObject({ password: '(set)' })
  })
})
