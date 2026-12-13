'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { isLocale, type Locale } from '@/i18n/config'
import { guardPublicForm } from '@/lib/security/guard'
import { normalizePhone } from '@/lib/phone'
import { bookSlot } from '@/lib/booking/create'
import { getActiveDoctor, getBookableService } from '@/lib/booking/data'
import { allowedPaymentModes } from '@/lib/booking/policy'
import { bookingFromCookie, setBookingCookie } from '@/lib/booking/cookie'
import { switchHeldToClinic } from '@/lib/booking/patient'
import type { BookingFieldError, BookingFormState } from '@/lib/booking/form-types'
import { INTAKE, intakePhotoFiles, validIntakePhotos } from '@/lib/booking/intake'
import { attachLead, isOpenLead, leadFromCookie, saveLead, setLeadCookie } from '@/lib/booking/lead'
import { tx } from '@/lib/i18n-text'

const text = (fd: FormData, k: string) => {
  const v = fd.get(k)
  return typeof v === 'string' ? v.trim() : ''
}

const detailsSchema = z.object({
  name: z.string().min(2).max(80),
  phone: z.string().min(6).max(24),
  // Optional: the phone number is how the clinic reaches the patient.
  email: z.union([z.literal(''), z.email().max(120)]),
  previousTreatment: z.string().min(INTAKE.previousTreatmentMin).max(INTAKE.previousTreatmentMax),
  concern: z.string().min(INTAKE.concernMin).max(INTAKE.concernMax),
  consent: z.literal(true),
})

const DETAIL_KEYS: BookingFieldError[] = ['name', 'phone', 'email', 'previousTreatment', 'concern', 'consent']

/** The booking steps already chosen (carried through the details step), as a /book URL. */
function flowUrl(locale: Locale, fd: FormData): string {
  const p = new URLSearchParams()
  const ok = { service: /^[a-z0-9-]{1,80}$/, mode: /^(in_clinic|video)$/, date: /^\d{4}-\d{2}-\d{2}$/, time: /^\d{2}:\d{2}$/ }
  for (const [k, re] of Object.entries(ok)) {
    const v = text(fd, k)
    if (re.test(v)) p.set(k, v)
  }
  const qs = p.toString()
  return `/${locale}/book${qs ? `?${qs}` : ''}#flow`
}

/**
 * Step 1 of online booking: the patient's details, previous treatment, concern and photos. Saved
 * straight away as a booking enquiry, so the clinic can call back if the patient goes no further;
 * then on to choosing a time.
 */
export async function saveBookingDetails(localeArg: Locale, _prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const values = {
    name: text(fd, 'name').slice(0, 80),
    phone: text(fd, 'phone').slice(0, 24),
    email: text(fd, 'email').slice(0, 120),
    previousTreatment: text(fd, 'previousTreatment').slice(0, INTAKE.previousTreatmentMax),
    concern: text(fd, 'concern').slice(0, INTAKE.concernMax),
    consent: fd.get('consent') === 'on',
  }
  const fail = (s: Omit<BookingFormState, 'values' | 'at'>): BookingFormState => ({ ...s, values, at: Date.now() })

  // Honeypot: real people never fill the hidden "website" field.
  if (text(fd, 'website')) return fail({ error: 'generic' })

  const photos = intakePhotoFiles(fd)
  const photosOk = validIntakePhotos(photos)
  const parsed = detailsSchema.safeParse(values)
  if (!parsed.success) {
    const fieldErrors: BookingFormState['fieldErrors'] = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]) as BookingFieldError
      if (DETAIL_KEYS.includes(key)) fieldErrors[key] = key
    }
    if (!photosOk) fieldErrors.photos = 'photos'
    return fail({ error: 'invalid', fieldErrors })
  }
  if (!photosOk) return fail({ error: 'invalid', fieldErrors: { photos: 'photos' } })
  const input = parsed.data
  const phone = normalizePhone(input.phone)
  if (!phone) return fail({ error: 'invalid', fieldErrors: { phone: 'phone' } })

  // Limits are per IP, and mobile networks put many people behind one address: keep them generous.
  // Turnstile (when configured) and the honeypot keep bots out.
  const guard = await guardPublicForm('booking-details', {
    max: 30,
    windowSeconds: 600,
    turnstileToken: text(fd, 'cf-turnstile-response') || null,
  })
  if (guard === 'rate_limited') return fail({ error: 'rateLimited' })
  if (guard === 'captcha_failed') return fail({ error: 'captcha' })

  const current = await leadFromCookie()
  let id: string
  try {
    id = await saveLead(
      { name: input.name, phone, email: input.email || null, previousTreatment: input.previousTreatment, concern: input.concern, locale, photos },
      isOpenLead(current) ? current : null,
    )
  } catch (err) {
    console.error('[booking] details not saved', err instanceof Error ? err.message : err)
    return fail({ error: 'generic' })
  }
  await setLeadCookie(id)
  redirect(flowUrl(locale, fd))
}

const bookSchema = z.object({
  service: z.string().regex(/^[a-z0-9-]{1,80}$/),
  mode: z.enum(['in_clinic', 'video']),
  start: z.iso.datetime(),
  payment: z.enum(['online', 'at_clinic']),
})

/**
 * Last step: book the chosen time for the patient whose details this browser gave in step 1, then
 * go to payment or the confirmation.
 */
export async function createBooking(localeArg: Locale, _prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const values = { payment: text(fd, 'payment') }
  const fail = (s: Omit<BookingFormState, 'values' | 'at'>): BookingFormState => ({ ...s, values, at: Date.now() })

  const parsed = bookSchema.safeParse({ service: text(fd, 'service'), mode: text(fd, 'mode'), start: text(fd, 'start'), payment: values.payment })
  if (!parsed.success) {
    return parsed.error.issues.some((i) => i.path[0] === 'payment') ? fail({ error: 'invalid', fieldErrors: { payment: 'payment' } }) : fail({ error: 'slotTaken' })
  }
  const input = parsed.data

  const lead = await leadFromCookie()
  if (!isOpenLead(lead)) return fail({ error: 'detailsMissing' })

  // The details step passed the security check; this step is rate limited only.
  const guard = await guardPublicForm('booking', { max: 20, windowSeconds: 600, captcha: false })
  if (guard === 'rate_limited') return fail({ error: 'rateLimited' })

  const [service, doctor] = await Promise.all([getBookableService(input.service), getActiveDoctor()])
  if (!service || !doctor) return fail({ error: 'serviceUnavailable' })
  const allowed = allowedPaymentModes(service, input.mode)
  const payment = allowed.includes(input.payment) ? input.payment : allowed.length === 1 ? allowed[0] : null
  if (!payment) return fail({ error: 'invalid', fieldErrors: { payment: 'payment' } })

  const result = await bookSlot({
    service,
    doctor,
    startISO: input.start,
    mode: input.mode,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    concern: lead.message,
    paymentMode: payment,
    source: 'online',
    locale,
    consent: lead.consent,
  })
  if (!result.ok) {
    if (result.error === 'slot_taken') return fail({ error: 'slotTaken' })
    if (result.error === 'payment_not_allowed') return fail({ error: 'invalid', fieldErrors: { payment: 'payment' } })
    if (result.error === 'mode_not_offered' || result.error === 'unavailable') return fail({ error: 'serviceUnavailable' })
    return fail({ error: 'generic' })
  }

  const { appointment, token } = result
  await attachLead(lead, appointment, tx(service.name, 'en'))
  await setBookingCookie(appointment.ref, token)
  if (appointment.status === 'held') redirect(`/${locale}/book/pay?ref=${appointment.ref}`)
  redirect(`/${locale}/book/confirmed?ref=${appointment.ref}`)
}

/**
 * From the payment step: keep the reserved time and pay at the clinic instead
 * (only where the service allows paying at the clinic for this consultation mode).
 */
export async function switchToPayAtClinic(localeArg: Locale, ref: string): Promise<void> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const found = await bookingFromCookie(ref)
  if (!found) redirect(`/${locale}/book/pay?ref=${encodeURIComponent(ref)}`)
  const { ctx, token } = found
  if (!(await switchHeldToClinic(ctx, { manageToken: token }))) redirect(`/${locale}/book/pay?ref=${ref}`)
  redirect(`/${locale}/book/confirmed?ref=${ref}`)
}
