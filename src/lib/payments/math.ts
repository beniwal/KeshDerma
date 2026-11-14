/** Pure money helpers for payments and refunds (integer paise). */

/**
 * Amount to refund now for a cancellation refund of `percent` of what was paid:
 * floor(paid × percent / 100) − already refunded, never negative.
 */
export function cancellationRefundPaise(paidPaise: number, percent: number, alreadyRefundedPaise: number): number {
  const pct = Math.min(100, Math.max(0, Math.floor(percent)))
  const target = Math.floor((paidPaise * pct) / 100)
  return Math.max(0, target - Math.max(0, alreadyRefundedPaise))
}

/** Target total refunded for a percentage (used by reserve_refund in the database). */
export function refundTargetPaise(paidPaise: number, percent: number): number {
  const pct = Math.min(100, Math.max(0, Math.floor(percent)))
  return Math.floor((paidPaise * pct) / 100)
}

/** Parse a rupee amount typed by staff ("500", "1,250.50") into paise. Returns null when invalid. */
export function rupeesToPaise(input: string): number | null {
  const clean = input.replace(/[,\s₹]/g, '')
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null
  const [whole, frac = ''] = clean.split('.')
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return Number.isSafeInteger(paise) ? paise : null
}

/** Paise to a plain decimal string for CSV and form defaults: 50050 -> "500.50". */
export function paiseToDecimal(paise: number): string {
  const sign = paise < 0 ? '-' : ''
  const abs = Math.abs(paise)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** True when an ISO instant is in the past (kept out of components so renders stay pure). */
export function isPast(iso: string | null | undefined, now: number = Date.now()): boolean {
  return !!iso && Date.parse(iso) <= now
}
