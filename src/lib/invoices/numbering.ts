import { financialYear } from '@/lib/time'

/**
 * Document numbering. Invoices and credit notes each have a consecutive series per Indian
 * financial year (April–March, IST), as GST rules expect:
 *   invoice      KDC/2026-27/0001
 *   credit note  KDC/CN/2026-27/0001
 * The counter (document_counters) is advanced inside issueDocument() in src/lib/db/procedures.ts,
 * in the same transaction as the insert, so a number is only consumed when the document row is written.
 */
export type DocumentSeries = 'INV' | 'CN'

export const DOCUMENT_PREFIX = 'KDC'

export function documentPrefix(series: DocumentSeries, fy: string): string {
  return series === 'INV' ? `${DOCUMENT_PREFIX}/${fy}/` : `${DOCUMENT_PREFIX}/CN/${fy}/`
}

export function formatDocumentNumber(series: DocumentSeries, fy: string, seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) throw new RangeError(`Invalid sequence ${seq}`)
  return `${documentPrefix(series, fy)}${String(seq).padStart(4, '0')}`
}

/** Financial year label for an issue instant ("2026-27"). */
export function documentFy(issuedAt: Date): string {
  return financialYear(issuedAt)
}

/** Storage-safe file name: "KDC/2026-27/0001" -> "KDC-2026-27-0001.pdf". */
export function documentFileName(number: string): string {
  return `${number.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`
}

/** Private storage path: invoices/2026-27/KDC-2026-27-0001.pdf. */
export function documentStoragePath(fy: string, number: string): string {
  return `invoices/${fy}/${documentFileName(number)}`
}
