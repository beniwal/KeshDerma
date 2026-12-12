import 'server-only'
import { randomBytes } from 'node:crypto'
import { cacheLife, cacheTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { TAGS } from '@/lib/cache-tags'
import { db as appDb, settings } from '@/lib/db'
import type { Conn } from '@/lib/db/connection'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import type { Json } from '@/lib/db/types'
import { env } from '@/lib/env'
import { openSecret, sealSecret } from '@/lib/security/secret-box'

/**
 * Keys for WhatsApp, Google and Cloudflare Turnstile, edited by the owner in
 * Admin → Settings → Integrations. Each integration is one row of the `settings` table
 * ("integration.whatsapp", …). Secret fields are encrypted with a key derived from
 * APP_TOKEN_SECRET, so changing that secret means entering them again.
 *
 * Until an integration is saved in admin, its environment variables are used instead. On that
 * first save, a secret left empty keeps the environment value, so moving to admin doesn't break
 * anything.
 */

const SPECS = {
  whatsapp: {
    plain: ['phoneNumberId', 'verifyToken', 'templateLang', 'receptionNumber'],
    secret: ['token', 'appSecret'],
  },
  google: {
    plain: ['serviceAccountEmail'],
    secret: ['placesKey', 'serviceAccountKey'],
  },
  turnstile: {
    plain: ['siteKey'],
    secret: ['secretKey'],
  },
} as const

export type IntegrationKey = keyof typeof SPECS
type PlainField<K extends IntegrationKey> = (typeof SPECS)[K]['plain'][number]
export type SecretField<K extends IntegrationKey> = (typeof SPECS)[K]['secret'][number]
type Field<K extends IntegrationKey> = PlainField<K> | SecretField<K>

/** As stored: plain fields as text, secret fields sealed (null when not set). */
export type StoredIntegration<K extends IntegrationKey> = Record<PlainField<K>, string> & Record<SecretField<K>, string | null>

/** The values in use. Secrets are decrypted; an unreadable one is '' and listed in `unreadable`. */
export type IntegrationConfig<K extends IntegrationKey> = Record<Field<K>, string> & {
  source: 'admin' | 'env'
  unreadable: SecretField<K>[]
}

/** A save from the admin form. An empty secret keeps the saved one; `clear` removes it. */
export type IntegrationInput<K extends IntegrationKey> = Record<Field<K>, string> & { clear?: SecretField<K>[] }

/** How each secret stands, for the form (never the value). */
export type SecretStatus = 'saved' | 'env' | 'unreadable' | 'none'

export const settingKey = (key: IntegrationKey) => `integration.${key}`
const purpose = (key: IntegrationKey) => `settings.integration.${key}`

const plainOf = <K extends IntegrationKey>(key: K) => SPECS[key].plain as readonly PlainField<K>[]
const secretsOf = <K extends IntegrationKey>(key: K) => SPECS[key].secret as readonly SecretField<K>[]

function schemaFor(key: IntegrationKey) {
  return z.object(
    Object.fromEntries([
      ...SPECS[key].plain.map((f) => [f, z.string()] as const),
      ...SPECS[key].secret.map((f) => [f, z.string().nullable()] as const),
    ]),
  )
}

/** The values from environment variables, used until the integration is saved in admin. */
export function envIntegration<K extends IntegrationKey>(key: K): Record<Field<K>, string> {
  const values: Record<IntegrationKey, Record<string, string>> = {
    whatsapp: {
      token: env.whatsapp.token ?? '',
      phoneNumberId: env.whatsapp.phoneNumberId ?? '',
      verifyToken: env.whatsapp.verifyToken ?? '',
      appSecret: env.whatsapp.appSecret ?? '',
      templateLang: env.whatsapp.templateLang,
      receptionNumber: env.receptionWhatsapp ?? '',
    },
    google: {
      placesKey: env.google.placesKey ?? '',
      serviceAccountEmail: env.google.serviceAccountEmail ?? '',
      serviceAccountKey: env.google.serviceAccountKey ?? '',
    },
    turnstile: {
      siteKey: env.turnstile.siteKey ?? '',
      secretKey: env.turnstile.secretKey ?? '',
    },
  }
  return values[key] as Record<Field<K>, string>
}

// ----------------------------------------------------------------------------- reading

export async function readStoredIntegration<K extends IntegrationKey>(key: K, db: Conn = appDb): Promise<StoredIntegration<K> | null> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, settingKey(key)))
  return parseStored(key, row?.value)
}

function parseStored<K extends IntegrationKey>(key: K, value: unknown): StoredIntegration<K> | null {
  const parsed = schemaFor(key).safeParse(value)
  return parsed.success ? (parsed.data as StoredIntegration<K>) : null
}

function configFromStored<K extends IntegrationKey>(key: K, stored: StoredIntegration<K>): IntegrationConfig<K> {
  const out: Record<string, string> = {}
  const unreadable: SecretField<K>[] = []
  for (const f of plainOf(key)) out[f] = stored[f] as string
  for (const f of secretsOf(key)) {
    const sealed = stored[f] as string | null
    const plain = sealed ? openSecret(sealed, purpose(key)) : ''
    if (plain === null) unreadable.push(f)
    out[f] = plain ?? ''
  }
  return { ...(out as Record<Field<K>, string>), source: 'admin', unreadable }
}

/** The settings in use: saved in admin, or else the environment variables. */
export async function getIntegrationConfig<K extends IntegrationKey>(key: K, db: Conn = appDb): Promise<IntegrationConfig<K>> {
  return configFrom(key, await readStoredIntegration(key, db))
}

function configFrom<K extends IntegrationKey>(key: K, stored: StoredIntegration<K> | null): IntegrationConfig<K> {
  if (stored) return configFromStored(key, stored)
  return { ...envIntegration(key), source: 'env', unreadable: [] }
}

export async function secretStatus<K extends IntegrationKey>(key: K, db: Conn = appDb): Promise<Record<SecretField<K>, SecretStatus>> {
  const stored = await readStoredIntegration(key, db)
  const fromEnv = envIntegration(key)
  const config = configFrom(key, stored)
  const out = {} as Record<SecretField<K>, SecretStatus>
  for (const f of secretsOf(key)) {
    if (!stored) out[f] = fromEnv[f] ? 'env' : 'none'
    else if (config.unreadable.includes(f)) out[f] = 'unreadable'
    else out[f] = stored[f] ? 'saved' : 'none'
  }
  return out
}

// ----------------------------------------------------------------------------- per integration

export type WhatsAppConfig = IntegrationConfig<'whatsapp'>
export type GoogleConfig = IntegrationConfig<'google'>
export type TurnstileConfig = IntegrationConfig<'turnstile'>

export const getWhatsAppConfig = (db: Conn = appDb): Promise<WhatsAppConfig> => getIntegrationConfig('whatsapp', db)
export const getGoogleConfig = (db: Conn = appDb): Promise<GoogleConfig> => getIntegrationConfig('google', db)
export const getTurnstileConfig = (db: Conn = appDb): Promise<TurnstileConfig> => getIntegrationConfig('turnstile', db)

/** WhatsApp messages are sent with an access token and a phone number ID; otherwise logged as "skipped". */
export async function whatsappConfigured(c?: WhatsAppConfig): Promise<boolean> {
  c ??= await getWhatsAppConfig()
  return Boolean(c.token && c.phoneNumberId)
}

/** The language code of the English templates ("en" or "en_US"), as created in WhatsApp Manager. */
export async function whatsappTemplateLang(c?: WhatsAppConfig): Promise<string> {
  c ??= await getWhatsAppConfig()
  return c.templateLang || 'en'
}

/** Reception's WhatsApp number for staff alerts, or null (callers fall back to the clinic number). */
export async function receptionWhatsapp(c?: WhatsAppConfig): Promise<string | null> {
  c ??= await getWhatsAppConfig()
  return c.receptionNumber || null
}

export async function googleCalendarConfigured(c?: GoogleConfig): Promise<boolean> {
  c ??= await getGoogleConfig()
  return Boolean(c.serviceAccountEmail && c.serviceAccountKey)
}

export async function googlePlacesConfigured(c?: GoogleConfig): Promise<boolean> {
  c ??= await getGoogleConfig()
  return Boolean(c.placesKey)
}

/**
 * Turnstile is checked only when both keys are set: with the secret alone, forms would show no
 * widget and every submission would fail the check.
 */
export async function turnstileConfigured(c?: TurnstileConfig): Promise<boolean> {
  c ??= await getTurnstileConfig()
  return Boolean(c.siteKey && c.secretKey)
}

/**
 * The public Turnstile site key for the website's forms, or null when Turnstile is off. Cached with
 * the other settings, so saving in admin updates the pages. It checks that a secret key is saved
 * without decrypting it, so it never needs APP_TOKEN_SECRET while pages are prerendered.
 */
export async function getTurnstileSiteKey(): Promise<string | null> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.settings)
  const stored = await readStoredIntegration('turnstile')
  if (stored) return stored.siteKey && stored.secretKey ? stored.siteKey : null
  return env.turnstile.siteKey && env.turnstile.secretKey ? env.turnstile.siteKey : null
}

// ----------------------------------------------------------------------------- saving

/** A random verify token for the Meta webhook handshake. */
export function newVerifyToken(): string {
  return randomBytes(18).toString('base64url')
}

/**
 * The service account private key as PEM. Accepts the key itself, the key with "\n" written out (as
 * copied from the JSON file), or the whole JSON key file.
 */
export function parseServiceAccountKey(input: string): { privateKey: string; clientEmail: string | null } {
  const raw = input.trim()
  if (raw.startsWith('{')) {
    try {
      const json = JSON.parse(raw) as { private_key?: unknown; client_email?: unknown }
      return {
        privateKey: typeof json.private_key === 'string' ? json.private_key.trim() : '',
        clientEmail: typeof json.client_email === 'string' ? json.client_email.trim() : null,
      }
    } catch {
      return { privateKey: '', clientEmail: null }
    }
  }
  return { privateKey: raw.replace(/\\n/g, '\n').replace(/\r\n/g, '\n'), clientEmail: null }
}

/** What a save would store, given the saved settings. */
export function buildStoredIntegration<K extends IntegrationKey>(
  key: K,
  input: IntegrationInput<K>,
  current: StoredIntegration<K> | null,
  fromEnv: Record<Field<K>, string> = envIntegration(key),
): StoredIntegration<K> {
  const out: Record<string, string | null> = {}
  for (const f of plainOf(key)) out[f] = input[f].trim()
  for (const f of secretsOf(key)) {
    const typed = input[f].trim()
    if (input.clear?.includes(f)) out[f] = null
    else if (typed) out[f] = sealSecret(typed, purpose(key))
    else if (current) out[f] = current[f] as string | null
    else out[f] = fromEnv[f] ? sealSecret(fromEnv[f], purpose(key)) : null
  }
  return out as StoredIntegration<K>
}

/** The settings as they'd be used, before saving (for "Send test message"). */
export function configFromInput<K extends IntegrationKey>(key: K, input: IntegrationInput<K>, current: StoredIntegration<K> | null): IntegrationConfig<K> {
  return configFromStored(key, buildStoredIntegration(key, input, current))
}

/** For the audit log: which secrets are set, never their values. */
export function redactIntegration<K extends IntegrationKey>(key: K, s: StoredIntegration<K> | null): Json {
  if (!s) return null
  const out: Record<string, Json> = { ...(s as Record<string, string | null>) }
  for (const f of secretsOf(key)) out[f] = s[f] ? '(set)' : null
  return out
}

/**
 * Saves the integration. The saved row is locked while the new value is built from it, so two
 * saves at once can't both keep (or drop) a secret based on a stale read.
 */
export async function saveIntegration<K extends IntegrationKey>(
  key: K,
  input: IntegrationInput<K>,
  userId: string | null,
  db: Conn = appDb,
): Promise<{ before: StoredIntegration<K> | null; after: StoredIntegration<K> }> {
  return withTx(db, async (tx) => {
    const [row] = await tx
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, settingKey(key)))
      .for('update')
    const before = parseStored(key, row?.value)
    const after = buildStoredIntegration(key, input, before)
    const set = { value: after as unknown as Json, updated_by: userId, updated_at: iso() }
    await tx
      .insert(settings)
      .values({ key: settingKey(key), ...set })
      .onDuplicateKeyUpdate({ set })
    return { before, after }
  })
}
