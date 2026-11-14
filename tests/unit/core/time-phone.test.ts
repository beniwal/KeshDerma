import { describe, expect, it } from 'vitest'
import { addDays, financialYear, istDayRange, istToUtc, utcToIstParts, weekdayOf } from '@/lib/time'
import { normalizePhone, waLink } from '@/lib/phone'
import { withLocale, href } from '@/i18n/config'
import { format, plural } from '@/i18n/translate'

describe('IST time helpers', () => {
  it('converts IST wall clock to UTC and back', () => {
    const at = istToUtc('2026-11-09', '10:30')
    expect(at.toISOString()).toBe('2026-11-09T05:00:00.000Z')
    expect(utcToIstParts(at)).toMatchObject({ date: '2026-11-09', time: '10:30', weekday: 1, minutes: 630 })
  })
  it('handles the IST day boundary', () => {
    const late = new Date('2026-11-08T19:00:00Z') // 00:30 IST on the 9th
    expect(utcToIstParts(late).date).toBe('2026-11-09')
    const { start, end } = istDayRange('2026-11-09')
    expect(start.toISOString()).toBe('2026-11-08T18:30:00.000Z')
    expect(end.toISOString()).toBe('2026-11-09T18:30:00.000Z')
  })
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(weekdayOf('2026-11-08')).toBe(0)
  })
  it('computes the Indian financial year in IST', () => {
    expect(financialYear(new Date('2027-03-31T18:00:00Z'))).toBe('2026-27') // 23:30 IST 31 Mar
    expect(financialYear(new Date('2027-03-31T18:31:00Z'))).toBe('2027-28') // 00:01 IST 1 Apr
  })
})

describe('phone normalisation', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['+91-98765-43210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['+44 7700 900123', '+447700900123'],
  ])('%s -> %s', (input, out) => expect(normalizePhone(input)).toBe(out))
  it.each(['12345', '5876543210', '+91 12345 67890', ''])('rejects %s', (input) => expect(normalizePhone(input)).toBeNull())
  it('builds wa.me links', () => {
    expect(waLink('+919876543210', 'Hi there')).toBe('https://wa.me/919876543210?text=Hi%20there')
  })
})

describe('locale paths and formatting', () => {
  it('swaps locale prefixes', () => {
    expect(withLocale('/en/blog/acne', 'hi')).toBe('/hi/blog/acne')
    expect(withLocale('/en', 'hi')).toBe('/hi')
    expect(withLocale('/blog', 'en')).toBe('/en/blog')
    expect(href('hi', '/conditions')).toBe('/hi/conditions')
  })
  it('formats templates', () => {
    expect(format('Hello {name}', { name: 'Asha' })).toBe('Hello Asha')
    expect(plural('{count} slot|{count} slots', 1)).toBe('1 slot')
    expect(plural('{count} slot|{count} slots', 3)).toBe('3 slots')
  })
})
