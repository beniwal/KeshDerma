import 'server-only'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db as appDb, settings } from '@/lib/db'
import type { Conn } from '@/lib/db/connection'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import type { Json } from '@/lib/db/types'
import { env } from '@/lib/env'
import { openSecret, sealSecret } from '@/lib/security/secret-box'

/**
 * Email (SMTP) settings, edited by the owner in Admin → Settings → Email and stored in the
 * `settings` table under "email". The password is encrypted with a key derived from
 * APP_TOKEN_SECRET, so changing that secret means entering the password again.
 *
 * Until settings are saved in admin, the SMTP_* environment variables are used instead.
 */
export const EMAIL_SETTING_KEY = 'email'
export const DEFAULT_FROM_NAME = 'KeshDerma Clinic'

const storedSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  secure: z.boolean(),
  user: z.string(),
  /** Encrypted with encryptSecret(); null when no password is set. */
  password: z.string().nullable(),
  fromName: z.string(),
  fromAddress: z.string(),
  receptionEmail: z.string(),
})
export type StoredEmailSettings = z.infer<typeof storedSchema>

export type EmailConfig = {
  source: 'admin' | 'env'
  host: string
  port: number
  /** true: TLS from the start (port 465). false: STARTTLS upgrade (587, 25). */
  secure: boolean
  user: string
  password: string
  /** The From header, e.g. "KeshDerma Clinic" <clinic@example.com>. Empty when no address is set. */
  from: string
  receptionEmail: string
  /** A password is stored but can't be decrypted (APP_TOKEN_SECRET changed). */
  passwordUnreadable: boolean
}

// ----------------------------------------------------------------------------- encryption

const PURPOSE = 'settings.email.password'

/** AES-256-GCM, stored as "v1.<iv>.<tag>.<ciphertext>" in base64url. */
export function encryptSecret(plain: string, secret: string = env.tokenSecret): string {
  return sealSecret(plain, PURPOSE, secret)
}

/** The plain text, or null when the value is malformed or was encrypted with another secret. */
export function decryptSecret(token: string, secret: string = env.tokenSecret): string | null {
  return openSecret(token, PURPOSE, secret)
}

// ----------------------------------------------------------------------------- reading

export async function readStoredEmailSettings(db: Conn = appDb): Promise<StoredEmailSettings | null> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, EMAIL_SETTING_KEY))
  return parseStored(row?.value)
}

function parseStored(value: unknown): StoredEmailSettings | null {
  const parsed = storedSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function formatFrom(name: string, address: string): string {
  if (!address) return ''
  const clean = name.replace(/["\r\n]/g, '').trim()
  return clean ? `"${clean}" <${address}>` : address
}

const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

/** The From address used when none is entered: the SMTP username, if it is an email address. */
export function fromAddressFor(s: Pick<StoredEmailSettings, 'fromAddress' | 'user'>): string {
  return s.fromAddress || (looksLikeEmail(s.user) ? s.user : '')
}

/** The settings in use: saved in admin, or else the SMTP_* environment variables. */
export async function getEmailConfig(db: Conn = appDb): Promise<EmailConfig> {
  const stored = await readStoredEmailSettings(db)
  if (stored) {
    const password = stored.password ? decryptSecret(stored.password) : ''
    return {
      source: 'admin',
      host: stored.host,
      port: stored.port,
      secure: stored.secure,
      user: stored.user,
      password: password ?? '',
      from: formatFrom(stored.fromName, fromAddressFor(stored)),
      receptionEmail: stored.receptionEmail,
      passwordUnreadable: password === null,
    }
  }
  const e = env.email
  return {
    source: 'env',
    host: e.host ?? '',
    port: e.port,
    secure: e.secure,
    user: e.user ?? '',
    password: e.password,
    from: e.from,
    receptionEmail: e.receptionEmail ?? '',
    passwordUnreadable: false,
  }
}

/** DISABLE_EMAIL=1 on the server: nothing is sent, whatever is saved (test runs). */
export function emailDisabled(): boolean {
  return env.email.disabled
}

/** Email is sent only with a host and a From address; otherwise it is logged as "skipped". */
export async function emailConfigured(config?: EmailConfig): Promise<boolean> {
  config ??= await getEmailConfig()
  return !emailDisabled() && Boolean(config.host && config.from && !config.passwordUnreadable)
}

// ----------------------------------------------------------------------------- saving

export type EmailSettingsInput = Omit<StoredEmailSettings, 'password'> & {
  /** A new password. Empty keeps the saved one. */
  password: string
  clearPassword?: boolean
}

/** Gmail shows app passwords in groups of four ("abcd efgh ijkl mnop"); the spaces aren't part of it. */
export function normalizePassword(host: string, password: string): string {
  return /(^|\.)(gmail|googlemail)\.com$/i.test(host.trim()) ? password.replace(/\s+/g, '') : password
}

/**
 * What a save would store, given the saved settings. An empty password keeps the saved one; on the
 * first save (nothing saved yet) it keeps SMTP_PASSWORD, so moving to admin doesn't break sending.
 */
export function buildStoredEmailSettings(
  input: EmailSettingsInput,
  current: StoredEmailSettings | null,
  envPassword: string = env.email.password,
): StoredEmailSettings {
  const { clearPassword, password, ...rest } = input
  const newPassword = normalizePassword(input.host, password)
  const kept = current ? current.password : envPassword ? encryptSecret(envPassword) : null
  return {
    ...rest,
    password: clearPassword ? null : newPassword ? encryptSecret(newPassword) : kept,
  }
}

/** The settings as they'd be used, before saving (for "Send test email"). */
export function configFromInput(input: EmailSettingsInput, current: StoredEmailSettings | null): EmailConfig {
  const stored = buildStoredEmailSettings(input, current)
  const password = stored.password ? decryptSecret(stored.password) : ''
  return {
    source: 'admin',
    host: stored.host,
    port: stored.port,
    secure: stored.secure,
    user: stored.user,
    password: password ?? '',
    from: formatFrom(stored.fromName, fromAddressFor(stored)),
    receptionEmail: stored.receptionEmail,
    passwordUnreadable: password === null,
  }
}

/** For the audit log: whether a password is set, never the value. */
export function redactEmailSettings(s: StoredEmailSettings | null): Json {
  return s ? { ...s, password: s.password ? '(set)' : null } : null
}

/**
 * Saves the settings. The saved row is locked while the new value is built from it, so two saves
 * at once can't both keep (or drop) the password based on a stale read.
 */
export async function saveEmailSettings(
  input: EmailSettingsInput,
  userId: string | null,
  db: Conn = appDb,
): Promise<{ before: StoredEmailSettings | null; after: StoredEmailSettings }> {
  return withTx(db, async (tx) => {
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, EMAIL_SETTING_KEY)).for('update')
    const before = parseStored(row?.value)
    const after = buildStoredEmailSettings(input, before)
    const set = { value: after as unknown as Json, updated_by: userId, updated_at: iso() }
    await tx
      .insert(settings)
      .values({ key: EMAIL_SETTING_KEY, ...set })
      .onDuplicateKeyUpdate({ set })
    return { before, after }
  })
}

/** Where staff alerts and enquiries are emailed. Empty: no staff emails. */
export async function receptionEmail(db: Conn = appDb): Promise<string> {
  return (await getEmailConfig(db)).receptionEmail
}
