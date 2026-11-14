/**
 * Normalise user-entered phone numbers to E.164.
 * Accepts Indian mobiles in common forms ("98765 43210", "09876543210", "+91-98765-43210")
 * and any other number that already starts with "+" and a country code.
 */
export function normalizePhone(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  const digits = raw.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) {
    const rest = digits.slice(1).replace(/\D/g, '')
    if (rest.startsWith('91')) return isIndianMobile(rest.slice(2)) ? `+${rest}` : null
    return /^[1-9]\d{7,14}$/.test(rest) ? `+${rest}` : null
  }
  let local = digits.replace(/\D/g, '')
  if (local.length === 12 && local.startsWith('91')) local = local.slice(2)
  if (local.length === 11 && local.startsWith('0')) local = local.slice(1)
  return isIndianMobile(local) ? `+91${local}` : null
}

function isIndianMobile(tenDigits: string): boolean {
  return /^[6-9]\d{9}$/.test(tenDigits)
}

/** Digits only, without "+", as WhatsApp and wa.me expect. */
export function waNumber(e164: string): string {
  return e164.replace(/\D/g, '')
}

/** wa.me deep link with a pre-filled message. */
export function waLink(e164: string, text?: string): string {
  const base = `https://wa.me/${waNumber(e164)}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}

export function telLink(e164: string): string {
  return `tel:${e164}`
}
