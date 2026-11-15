/**
 * Dates, times and money as the clinic shows them. The clinic runs on India time (UTC+05:30, no
 * daylight saving), whatever time zone the phone is set to, so this shifts by the fixed offset and
 * reads UTC fields instead of relying on the phone's time zone data.
 */
const IST_OFFSET_MS = 330 * 60_000

export type Lang = 'en' | 'hi'

const NAMES: Record<Lang, { days: string[]; daysLong: string[]; months: string[]; today: string; tomorrow: string; yesterday: string | null }> = {
  en: {
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    daysLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
  },
  hi: {
    days: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
    daysLong: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
    months: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्तूबर', 'नवंबर', 'दिसंबर'],
    today: 'आज',
    tomorrow: 'कल',
    // "कल" means both; the date is clearer for yesterday.
    yesterday: null,
  },
}

type Instant = string | number | Date

function ist(value: Instant): Date {
  return new Date(new Date(value).getTime() + IST_OFFSET_MS)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Today's date in India, "YYYY-MM-DD". */
export function istToday(now: Instant = Date.now()): string {
  return ist(now).toISOString().slice(0, 10)
}

/** The India calendar date of an instant, "YYYY-MM-DD". */
export function istDate(value: Instant): string {
  return ist(value).toISOString().slice(0, 10)
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "10:30 am" */
export function formatTime(value: Instant): string {
  const d = ist(value)
  const h = d.getUTCHours()
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'am' : 'pm'}`
}

/** "Mon, 16 Nov" (with the year when it isn't this year); Hindi: "सोम, 16 नवंबर". */
export function formatDate(value: Instant, now: Instant = Date.now(), lang: Lang = 'en'): string {
  const d = ist(value)
  const n = NAMES[lang]
  const year = d.getUTCFullYear() !== ist(now).getUTCFullYear() ? ` ${d.getUTCFullYear()}` : ''
  return `${n.days[d.getUTCDay()]}, ${d.getUTCDate()} ${n.months[d.getUTCMonth()]}${year}`
}

/** "Monday, 16 Nov 2026"; Hindi: "सोमवार, 16 नवंबर 2026". */
export function formatDateLong(value: Instant, lang: Lang = 'en'): string {
  const d = ist(value)
  const n = NAMES[lang]
  return `${n.daysLong[d.getUTCDay()]}, ${d.getUTCDate()} ${n.months[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** "Mon, 16 Nov · 10:30 am" */
export function formatDateTime(value: Instant, now: Instant = Date.now(), lang: Lang = 'en'): string {
  return `${formatDate(value, now, lang)} · ${formatTime(value)}`
}

/** A calendar date ("YYYY-MM-DD") as "Mon, 16 Nov". */
export function formatCalendarDate(date: string, now: Instant = Date.now(), lang: Lang = 'en'): string {
  return formatDate(`${date}T00:00:00+05:30`, now, lang)
}

/** "Today", "Tomorrow", "Yesterday", or the date. */
export function relativeDay(date: string, now: Instant = Date.now(), lang: Lang = 'en'): string {
  const today = istToday(now)
  const n = NAMES[lang]
  if (date === today) return n.today
  if (date === addDays(today, 1)) return n.tomorrow
  if (date === addDays(today, -1) && n.yesterday) return n.yesterday
  return formatCalendarDate(date, now, lang)
}

/** Indian digit grouping: 1234567 → "12,34,567". */
function groupIndian(n: number): string {
  const s = String(Math.trunc(Math.abs(n)))
  if (s.length <= 3) return s
  const last3 = s.slice(-3)
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  return `${rest},${last3}`
}

/** Paise to rupees: 50000 → "₹500", 50050 → "₹500.50". */
export function formatINR(paise: number): string {
  const sign = paise < 0 ? '−' : ''
  const abs = Math.abs(Math.round(paise))
  const rupees = Math.floor(abs / 100)
  const rest = abs % 100
  return `${sign}₹${groupIndian(rupees)}${rest ? `.${pad(rest)}` : ''}`
}

/** Rupees typed by staff ("500", "750.50", "1,200") to paise, or null when it isn't an amount. */
export function rupeesToPaise(input: string): number | null {
  const clean = input.replace(/[,\s₹]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  const [r, p = ''] = clean.split('.')
  return Number(r) * 100 + Number(p.padEnd(2, '0'))
}

/** "+919876543210" → "+91 98765 43210"; other numbers are returned as they are. */
export function formatPhone(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone)
  return m ? `+91 ${m[1]} ${m[2]}` : phone
}
