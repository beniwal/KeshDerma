import { href, type Locale } from '@/i18n/config'

export type BookMode = 'in_clinic' | 'video'

/** Booking entry point: /{locale}/book?service=<slug>&mode=<mode>. */
export function bookHref(locale: Locale, service?: string, mode?: BookMode): string {
  const params = new URLSearchParams()
  if (service) params.set('service', service)
  if (mode) params.set('mode', mode)
  const q = params.toString()
  return `${href(locale, '/book')}${q ? `?${q}` : ''}`
}

/** Google Maps embed URL used by the click-to-load map facade. */
export function mapEmbedSrc(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}&z=16&output=embed`
}

/** One-line postal address from clinic settings. */
export function addressLine(a: { line1: string; line2?: string; city: string; state?: string; pincode?: string }): string {
  return [a.line1, a.line2, a.city, a.state, a.pincode].filter((p) => p && p.trim()).join(', ')
}

/** Initials for the monogram, e.g. "Dr. Devendra Sharma" -> "DS". */
export function initialsOf(name: string): string {
  const words = name
    .replace(/^(dr|doctor)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
  return words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}

/** A registration number is shown only once the placeholder has been replaced. */
export function isRealRegistration(value: string | null | undefined): value is string {
  return Boolean(value && value.trim() && !/^todo/i.test(value.trim()))
}

/**
 * Page titles that already name the clinic skip the layout's "| KeshDerma Clinic" suffix.
 */
export function brandedTitle(title: string): string | { absolute: string } {
  return /KeshDerma|केशडर्मा/.test(title) ? { absolute: title } : title
}
