import { describe, expect, it } from 'vitest'
import { buildIcs, foldLine, googleCalendarTemplateUrl, icsDate, icsEscape } from '@/lib/calendar/ics'

const base = {
  uid: 'abc123@keshderma.test',
  start: '2026-11-09T04:30:00.000Z',
  end: '2026-11-09T04:50:00.000Z',
  summary: 'Hair & Scalp Consultation · KeshDerma Clinic',
  stamp: new Date('2026-11-07T00:00:00Z'),
}

describe('ICS builder (RFC 5545)', () => {
  it('formats UTC date-times', () => {
    expect(icsDate('2026-11-09T04:30:00.000Z')).toBe('20261109T043000Z')
  })

  it('escapes text values', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
  })

  it('produces a well-formed VCALENDAR with CRLF line endings', () => {
    const ics = buildIcs({ ...base, description: 'Ref: X1\nDoctor: Dr. D', location: 'Line 1, City', organizer: { name: 'KeshDerma Clinic', email: 'care@example.com' }, sequence: 3, alarmsMinutesBefore: [120] })
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true)
    const unfolded = ics.replace(/\r\n /g, '')
    for (const line of [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:abc123@keshderma.test',
      'DTSTAMP:20261107T000000Z',
      'DTSTART:20261109T043000Z',
      'DTEND:20261109T045000Z',
      'DESCRIPTION:Ref: X1\\nDoctor: Dr. D',
      'LOCATION:Line 1\\, City',
      'ORGANIZER;CN=KeshDerma Clinic:mailto:care@example.com',
      'SEQUENCE:3',
      'STATUS:CONFIRMED',
      'TRIGGER:-PT120M',
      'END:VEVENT',
      'END:VCALENDAR',
    ]) {
      expect(unfolded).toContain(line)
    }
  })

  it('builds a cancellation for the same UID', () => {
    const ics = buildIcs({ ...base, method: 'CANCEL', alarmsMinutesBefore: [60] })
    expect(ics).toContain('METHOD:CANCEL')
    expect(ics).toContain('STATUS:CANCELLED')
    expect(ics).toContain('UID:abc123@keshderma.test')
    expect(ics).not.toContain('VALARM')
  })

  it('quotes organizer names containing separators', () => {
    expect(buildIcs({ ...base, organizer: { name: 'Clinic, Jaipur', email: 'a@b.c' } })).toContain('ORGANIZER;CN="Clinic, Jaipur":mailto:a@b.c')
  })

  it('folds long lines at 75 octets without splitting multi-byte characters', () => {
    const hindi = 'DESCRIPTION:' + 'नमस्ते केशडर्मा क्लिनिक '.repeat(8)
    const folded = foldLine(hindi)
    const enc = new TextEncoder()
    for (const physical of folded.split('\r\n')) {
      expect(enc.encode(physical).length).toBeLessThanOrEqual(75)
      expect(physical).not.toContain('�')
    }
    expect(folded.replace(/\r\n /g, '')).toBe(hindi)
    expect(foldLine('SHORT:line')).toBe('SHORT:line')
  })

  it('builds a Google Calendar template link', () => {
    const url = new URL(googleCalendarTemplateUrl({ ...base, location: 'Clinic' }))
    expect(url.hostname).toBe('calendar.google.com')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('dates')).toBe('20261109T043000Z/20261109T045000Z')
    expect(url.searchParams.get('text')).toBe(base.summary)
    expect(url.searchParams.get('location')).toBe('Clinic')
  })
})
