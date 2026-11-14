import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import QRCode from 'qrcode'

/**
 * Two-factor codes (TOTP, RFC 6238: SHA-1, 6 digits, 30-second steps), as used by Google
 * Authenticator, Microsoft Authenticator and 1Password.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP_SECONDS = 30

/** A new random secret, base32 encoded (160 bits). */
export function newTotpSecret(): string {
  let bits = ''
  for (const byte of randomBytes(20)) bits += byte.toString(2).padStart(8, '0')
  return bits.match(/.{5}/g)!.map((b) => ALPHABET[parseInt(b, 2)]).join('')
}

function decode(secret: string): Buffer {
  const clean = secret.replace(/=+$/, '').replace(/\s/g, '').toUpperCase()
  let bits = ''
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch)
    if (v < 0) throw new Error('Invalid base32 secret')
    bits += v.toString(2).padStart(5, '0')
  }
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
}

export function currentStep(at = Date.now()): number {
  return Math.floor(at / 1000 / STEP_SECONDS)
}

export function totpCode(secret: string, step = currentStep()): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', decode(secret)).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

/**
 * Checks a code against the current step and one step either side (clock drift).
 * Returns the matching step, or null. Pass the last accepted step to refuse a code being reused.
 */
export function verifyTotp(secret: string, code: string, lastStep: number | null = null, at = Date.now()): number | null {
  const given = Buffer.from(code.trim())
  if (!/^\d{6}$/.test(code.trim())) return null
  const now = currentStep(at)
  for (const step of [now - 1, now, now + 1]) {
    if (lastStep !== null && step <= lastStep) continue
    if (timingSafeEqual(given, Buffer.from(totpCode(secret, step)))) return step
  }
  return null
}

/** The otpauth:// link authenticator apps read from the QR code. */
export function totpUri(secret: string, account: string, issuer = 'KeshDerma'): string {
  const label = encodeURIComponent(`${issuer}:${account}`)
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`
}

/** The QR code for totpUri as an SVG data URL. */
export async function totpQrDataUrl(uri: string): Promise<string> {
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}
