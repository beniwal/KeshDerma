/**
 * RFC 5545 iCalendar builder (pure). Produces a single-event VCALENDAR with UTC times,
 * CRLF line endings, escaped text and lines folded at 75 octets without splitting UTF-8
 * characters (Hindi text is multi-byte).
 */

export type IcsEvent = {
  uid: string
  start: Date | string
  end: Date | string
  summary: string
  description?: string
  location?: string
  url?: string
  organizer?: { name: string; email: string }
  /** Increase on every change so calendar apps replace the earlier copy. */
  sequence?: number
  status?: 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED'
  /** PUBLISH for normal invites, CANCEL to remove an event from the attendee's calendar. */
  method?: 'PUBLISH' | 'CANCEL'
  /** Minutes before start for display alarms (e.g. [120]). */
  alarmsMinutesBefore?: number[]
  /** Creation stamp; defaults to now. Pass a fixed value in tests. */
  stamp?: Date
}

const toDate = (v: Date | string) => (typeof v === 'string' ? new Date(v) : v)

/** 2026-11-09T04:30:00.000Z -> 20261109T043000Z */
export function icsDate(v: Date | string): string {
  return toDate(v).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Escape TEXT values: backslash, semicolon, comma and newlines. */
export function icsEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

/** Fold a content line to at most 75 octets per physical line (continuations start with a space). */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const size = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines carry a leading space
    if (bytes + size > limit) {
      out.push(current)
      current = ch
      bytes = size
    } else {
      current += ch
      bytes += size
    }
  }
  out.push(current)
  return out.join('\r\n ')
}

function paramValue(v: string): string {
  // Parameter values with ":", ";" or "," must be quoted; quotes are not allowed inside.
  const clean = v.replace(/"/g, "'")
  return /[:;,]/.test(clean) ? `"${clean}"` : clean
}

export function buildIcs(ev: IcsEvent): string {
  const method = ev.method ?? 'PUBLISH'
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KeshDerma Clinic//Appointments//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${ev.uid}`,
    `DTSTAMP:${icsDate(ev.stamp ?? new Date())}`,
    `DTSTART:${icsDate(ev.start)}`,
    `DTEND:${icsDate(ev.end)}`,
    `SUMMARY:${icsEscape(ev.summary)}`,
  ]
  if (ev.description) lines.push(`DESCRIPTION:${icsEscape(ev.description)}`)
  if (ev.location) lines.push(`LOCATION:${icsEscape(ev.location)}`)
  if (ev.url) lines.push(`URL:${ev.url}`)
  if (ev.organizer) lines.push(`ORGANIZER;CN=${paramValue(ev.organizer.name)}:mailto:${ev.organizer.email}`)
  lines.push(`SEQUENCE:${Math.max(0, Math.floor(ev.sequence ?? 0))}`)
  lines.push(`STATUS:${method === 'CANCEL' ? 'CANCELLED' : (ev.status ?? 'CONFIRMED')}`)
  lines.push('TRANSP:OPAQUE')
  if (method !== 'CANCEL') {
    for (const m of ev.alarmsMinutesBefore ?? []) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(ev.summary)}`, `TRIGGER:-PT${Math.max(0, Math.round(m))}M`, 'END:VALARM')
    }
  }
  lines.push('END:VEVENT', 'END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** "Add to Google Calendar" template link (opens a prefilled event in the browser/app). */
export function googleCalendarTemplateUrl(ev: Pick<IcsEvent, 'start' | 'end' | 'summary' | 'description' | 'location'>): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.summary,
    dates: `${icsDate(ev.start)}/${icsDate(ev.end)}`,
    ctz: 'Asia/Kolkata',
  })
  if (ev.description) params.set('details', ev.description)
  if (ev.location) params.set('location', ev.location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
