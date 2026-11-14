/**
 * Timestamps are stored as UTC ISO strings so they compare and sort as text. Normalise every
 * timestamp before writing it or filtering on it: inputs like "2026-11-14T10:00:00+05:30" or a
 * Date must become "2026-11-14T04:30:00.000Z".
 */
export function iso(value: Date | string | number = new Date()): string {
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid timestamp: ${String(value)}`)
  return d.toISOString()
}

/** ISO timestamp `minutes` from now (negative for the past). */
export function isoIn(minutes: number, from: Date | string | number = new Date()): string {
  return new Date(new Date(from).getTime() + minutes * 60_000).toISOString()
}
