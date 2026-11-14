import { describe, expect, it } from 'vitest'
import { addressLine, bookHref, brandedTitle, initialsOf, isRealRegistration, mapEmbedSrc } from '@/components/marketing/links'
import { groupHours } from '@/components/marketing/hours'
import { contentIcon } from '@/components/marketing/icons'
import { Leaf, Wind } from 'lucide-react'

describe('bookHref', () => {
  it('builds the booking entry point with an optional service and mode', () => {
    expect(bookHref('en')).toBe('/en/book')
    expect(bookHref('hi', 'hair-analysis')).toBe('/hi/book?service=hair-analysis')
    expect(bookHref('en', 'video-consultation', 'video')).toBe('/en/book?service=video-consultation&mode=video')
  })
})

describe('mapEmbedSrc', () => {
  it('points at the Google Maps embed for the coordinates', () => {
    expect(mapEmbedSrc(26.9124, 75.7873)).toBe('https://www.google.com/maps?q=26.9124,75.7873&z=16&output=embed')
  })
})

describe('addressLine', () => {
  it('joins the non-empty parts', () => {
    expect(addressLine({ line1: '12 MI Road', line2: '', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' })).toBe(
      '12 MI Road, Jaipur, Rajasthan, 302001',
    )
  })
})

describe('initialsOf', () => {
  it('drops the title and takes up to two initials', () => {
    expect(initialsOf('Dr. Devendra')).toBe('D')
    expect(initialsOf('Dr Devendra Sharma')).toBe('DS')
    expect(initialsOf('Asha Rani Verma')).toBe('AR')
  })
})

describe('isRealRegistration', () => {
  it('hides the seeded placeholder', () => {
    expect(isRealRegistration('TODO-REGISTRATION-NO')).toBe(false)
    expect(isRealRegistration('')).toBe(false)
    expect(isRealRegistration(null)).toBe(false)
    expect(isRealRegistration('RAJ/AYU/12345')).toBe(true)
  })
})

describe('groupHours', () => {
  const hours = [
    { days: { en: 'Monday – Saturday', hi: 'सोमवार – शनिवार' }, open: '10:00', close: '13:30' },
    { days: { en: 'Monday – Saturday', hi: 'सोमवार – शनिवार' }, open: '17:00', close: '20:00' },
    { days: { en: 'Sunday', hi: 'रविवार' }, open: null, close: null },
  ]

  it('merges sessions on the same days and keeps closed days', () => {
    const rows = groupHours(hours, 'en')
    expect(rows).toHaveLength(2)
    expect(rows[0].days).toBe('Monday – Saturday')
    expect(rows[0].times).toHaveLength(2)
    expect(rows[0].times[0]).toMatch(/10:00\s?am\s–\s1:30\s?pm/i)
    expect(rows[1]).toEqual({ days: 'Sunday', times: [] })
  })

  it('uses the Hindi day names', () => {
    expect(groupHours(hours, 'hi')[1].days).toBe('रविवार')
  })
})

describe('contentIcon', () => {
  it('maps known icon names and falls back to a leaf', () => {
    expect(contentIcon('wind')).toBe(Wind)
    expect(contentIcon('unknown-icon')).toBe(Leaf)
    expect(contentIcon(null)).toBe(Leaf)
  })
})

describe('brandedTitle', () => {
  it('skips the title template when the clinic is already named', () => {
    expect(brandedTitle('About KeshDerma Clinic')).toEqual({ absolute: 'About KeshDerma Clinic' })
    expect(brandedTitle('केशडर्मा क्लिनिक के बारे में')).toEqual({ absolute: 'केशडर्मा क्लिनिक के बारे में' })
    expect(brandedTitle('Clinic Gallery')).toBe('Clinic Gallery')
  })
})
