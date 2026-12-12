import { localeLabels, type Locale } from '@/i18n/config'
import { CLINIC_TZ } from '@/lib/time'

/** Format paise as Indian rupees: 50000 -> "₹500". Shows paise only when non-zero. */
export function formatINR(paise: number, locale: Locale = 'en'): string {
  const rupees = paise / 100
  return new Intl.NumberFormat(localeLabels[locale].intl, {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees)
}

type DateStyle = 'date' | 'dateLong' | 'time' | 'dateTime' | 'weekdayDate' | 'monthYear' | 'dayMonth'

const dateStyles: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  dateLong: { day: 'numeric', month: 'long', year: 'numeric' },
  time: { hour: 'numeric', minute: '2-digit', hour12: true },
  dateTime: { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true },
  weekdayDate: { weekday: 'long', day: 'numeric', month: 'long' },
  monthYear: { month: 'long', year: 'numeric' },
  dayMonth: { day: 'numeric', month: 'short' },
}

/** Format an instant in clinic time (IST). Accepts Date or ISO string. */
export function formatDate(value: Date | string, style: DateStyle = 'date', locale: Locale = 'en'): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat(localeLabels[locale].intl, { ...dateStyles[style], timeZone: CLINIC_TZ }).format(d)
}

/** Format a plain YYYY-MM-DD calendar date without time zone shifts. */
export function formatISODate(date: string, style: DateStyle = 'date', locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(localeLabels[locale].intl, { ...dateStyles[style], timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

/** "10:00" -> "10:00 am" style label in the locale. */
export function formatHHMM(t: string, locale: Locale = 'en'): string {
  const [h, m] = t.split(':').map(Number)
  return new Intl.DateTimeFormat(localeLabels[locale].intl, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2000, 0, 1, h, m)))
}

/** "+919876543210" -> "+91 98765 43210". */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164)
  if (m) return `+91 ${m[1]} ${m[2]}`
  return e164
}

/** "Jaipur, Rajasthan 302001", skipping any part that is empty. */
export function cityLine(a: { city: string; state?: string; pincode?: string }): string {
  const place = [a.city, a.state].map((p) => p?.trim()).filter(Boolean).join(', ')
  return [place, a.pincode?.trim()].filter(Boolean).join(' ')
}

/** The postal address as lines, skipping empty parts. */
export function addressLines(a: { line1: string; line2?: string; city: string; state?: string; pincode?: string }): string[] {
  return [a.line1, a.line2, cityLine(a)].map((l) => l?.trim() ?? '').filter(Boolean)
}

export function formatNumber(n: number, locale: Locale = 'en'): string {
  return new Intl.NumberFormat(localeLabels[locale].intl).format(n)
}
