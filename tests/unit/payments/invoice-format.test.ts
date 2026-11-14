import { describe, expect, it } from 'vitest'
import { amountInWords, indianNumberWords } from '@/lib/invoices/words'
import { documentFileName, documentFy, documentPrefix, documentStoragePath, formatDocumentNumber } from '@/lib/invoices/numbering'

describe('amount in words (Indian numbering system)', () => {
  it('reads whole rupees', () => {
    expect(amountInWords(50000)).toBe('Rupees Five Hundred Only')
    expect(amountInWords(120000)).toBe('Rupees One Thousand Two Hundred Only')
    expect(amountInWords(100)).toBe('Rupees One Only')
    expect(amountInWords(0)).toBe('Rupees Zero Only')
  })

  it('uses lakh and crore, not million', () => {
    expect(indianNumberWords(100000)).toBe('One Lakh')
    expect(indianNumberWords(1234567)).toBe('Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven')
    expect(indianNumberWords(10000000)).toBe('One Crore')
    expect(indianNumberWords(987654321)).toBe('Ninety Eight Crore Seventy Six Lakh Fifty Four Thousand Three Hundred Twenty One')
    expect(indianNumberWords(1000000000)).toBe('One Hundred Crore')
  })

  it('handles teens, tens and zero groups', () => {
    expect(indianNumberWords(11)).toBe('Eleven')
    expect(indianNumberWords(40)).toBe('Forty')
    expect(indianNumberWords(1005)).toBe('One Thousand Five')
    expect(indianNumberWords(100100)).toBe('One Lakh One Hundred')
  })

  it('adds paise', () => {
    expect(amountInWords(12345678)).toBe('Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Seventy Eight Paise Only')
    expect(amountInWords(1050)).toBe('Rupees Ten and Fifty Paise Only')
    expect(amountInWords(5)).toBe('Five Paise Only')
  })

  it('rejects fractions and negatives', () => {
    expect(() => amountInWords(10.5)).toThrow(RangeError)
    expect(() => amountInWords(-100)).toThrow(RangeError)
  })
})

describe('invoice and credit-note numbering', () => {
  it('formats per series and financial year with four-digit sequence', () => {
    expect(formatDocumentNumber('INV', '2026-27', 1)).toBe('KDC/2026-27/0001')
    expect(formatDocumentNumber('INV', '2026-27', 42)).toBe('KDC/2026-27/0042')
    expect(formatDocumentNumber('CN', '2026-27', 7)).toBe('KDC/CN/2026-27/0007')
    expect(formatDocumentNumber('INV', '2027-28', 12345)).toBe('KDC/2027-28/12345')
    expect(documentPrefix('CN', '2026-27')).toBe('KDC/CN/2026-27/')
    expect(() => formatDocumentNumber('INV', '2026-27', 0)).toThrow()
  })

  it('switches financial year at midnight IST on 1 April, not UTC', () => {
    // 31 Mar 2027 23:59:59 IST = 18:29:59 UTC → still FY 2026-27.
    expect(documentFy(new Date('2027-03-31T18:29:59Z'))).toBe('2026-27')
    // 1 Apr 2027 00:00 IST = 31 Mar 18:30 UTC → FY 2027-28 (although it is still 31 March in UTC).
    expect(documentFy(new Date('2027-03-31T18:30:00Z'))).toBe('2027-28')
    expect(documentFy(new Date('2027-01-15T06:00:00Z'))).toBe('2026-27')
    expect(documentFy(new Date('2026-04-01T00:00:00+05:30'))).toBe('2026-27')
    expect(documentFy(new Date('2099-12-31T00:00:00Z'))).toBe('2099-00')
  })

  it('a document issued either side of the boundary starts a new sequence label', () => {
    const before = formatDocumentNumber('INV', documentFy(new Date('2027-03-31T18:29:59Z')), 873)
    const after = formatDocumentNumber('INV', documentFy(new Date('2027-03-31T18:30:00Z')), 1)
    expect(before).toBe('KDC/2026-27/0873')
    expect(after).toBe('KDC/2027-28/0001')
  })

  it('builds storage-safe file names and private paths', () => {
    expect(documentFileName('KDC/2026-27/0001')).toBe('KDC-2026-27-0001.pdf')
    expect(documentStoragePath('2026-27', 'KDC/CN/2026-27/0003')).toBe('invoices/2026-27/KDC-CN-2026-27-0003.pdf')
  })
})
