import { describe, expect, it } from 'vitest'
import { addDays, formatCalendarDate, formatDate, formatDateTime, formatINR, formatPhone, formatTime, istDate, istToday, relativeDay, rupeesToPaise } from '../src/format'
import { statusTone } from '../src/theme'

const NOW = '2026-11-15T12:00:00.000Z'

describe('India time', () => {
  it('uses India time whatever the instant', () => {
    // 20:00 UTC is 01:30 the next day in India.
    expect(istDate('2026-11-15T20:00:00.000Z')).toBe('2026-11-16')
    expect(istToday('2026-11-15T18:29:00.000Z')).toBe('2026-11-15')
    expect(istToday('2026-11-15T18:31:00.000Z')).toBe('2026-11-16')
    expect(formatTime('2026-11-16T04:30:00.000Z')).toBe('10:00 am')
    expect(formatTime('2026-11-16T06:30:00.000Z')).toBe('12:00 pm')
    expect(formatTime('2026-11-15T18:30:00.000Z')).toBe('12:00 am')
  })

  it('formats dates, adding the year only when it differs', () => {
    expect(formatDate('2026-11-16T04:30:00.000Z', NOW)).toBe('Mon, 16 Nov')
    expect(formatDate('2027-01-04T04:30:00.000Z', NOW)).toBe('Mon, 4 Jan 2027')
    expect(formatDateTime('2026-11-16T04:30:00.000Z', NOW)).toBe('Mon, 16 Nov · 10:00 am')
    expect(formatCalendarDate('2026-11-16', NOW)).toBe('Mon, 16 Nov')
  })

  it('names nearby days', () => {
    expect(relativeDay('2026-11-15', NOW)).toBe('Today')
    expect(relativeDay('2026-11-16', NOW)).toBe('Tomorrow')
    expect(relativeDay('2026-11-14', NOW)).toBe('Yesterday')
    expect(relativeDay('2026-11-20', NOW)).toBe('Fri, 20 Nov')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('Hindi', () => {
  it('names days and months in Hindi', () => {
    expect(formatDate('2026-11-16T04:30:00.000Z', NOW, 'hi')).toBe('सोम, 16 नवंबर')
    expect(relativeDay('2026-11-15', NOW, 'hi')).toBe('आज')
    expect(relativeDay('2026-11-16', NOW, 'hi')).toBe('कल')
    // "कल" also means yesterday, so yesterday shows the date.
    expect(relativeDay('2026-11-14', NOW, 'hi')).toBe('शनि, 14 नवंबर')
  })
})

describe('money and phones', () => {
  it('formats rupees with Indian grouping', () => {
    expect(formatINR(50000)).toBe('₹500')
    expect(formatINR(50050)).toBe('₹500.50')
    expect(formatINR(123456700)).toBe('₹12,34,567')
    expect(formatINR(-30000)).toBe('−₹300')
    expect(formatINR(0)).toBe('₹0')
  })

  it('reads amounts typed by staff', () => {
    expect(rupeesToPaise('500')).toBe(50000)
    expect(rupeesToPaise('750.5')).toBe(75050)
    expect(rupeesToPaise('₹1,200')).toBe(120000)
    expect(rupeesToPaise('12.345')).toBeNull()
    expect(rupeesToPaise('abc')).toBeNull()
  })

  it('spaces Indian mobile numbers', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210')
    expect(formatPhone('+447700900123')).toBe('+447700900123')
  })

  it('picks a tone per status', () => {
    expect(statusTone('confirmed')).toBe('green')
    expect(statusTone('held')).toBe('gold')
    expect(statusTone('cancelled')).toBe('danger')
    expect(statusTone('expired')).toBe('muted')
  })
})
