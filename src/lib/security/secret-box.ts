import 'server-only'
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { env } from '@/lib/env'

/**
 * Encryption for secrets saved in the `settings` table (SMTP password, API keys). The key is
 * derived from APP_TOKEN_SECRET and a per-use `purpose`, so changing that secret means entering
 * the saved secrets again.
 */
function keyFor(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'keshderma', purpose, 32))
}

/** AES-256-GCM, stored as "v1.<iv>.<tag>.<ciphertext>" in base64url. */
export function sealSecret(plain: string, purpose: string, secret: string = env.tokenSecret): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFor(secret, purpose), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.')
}

/** The plain text, or null when the value is malformed or was sealed with another secret or purpose. */
export function openSecret(token: string, purpose: string, secret: string = env.tokenSecret): string | null {
  const [v, iv, tag, data] = token.split('.')
  if (v !== 'v1' || !iv || !tag || data === undefined) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyFor(secret, purpose), Buffer.from(iv, 'base64url'))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
