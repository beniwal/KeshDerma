'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { isLocale, type Locale } from '@/i18n/config'
import { guardPublicForm } from '@/lib/security/guard'
import { normalizePhone } from '@/lib/phone'
import { and, eq, gt } from 'drizzle-orm'
import { db, appointments } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { audit } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { staffText } from '@/lib/notify/templates/booking'
import { bookSlot } from '@/lib/booking/create'
import { getActiveDoctor, getBookableService } from '@/lib/booking/data'
import { allowedPaymentModes } from '@/lib/booking/policy'
import { bookingFromCookie, setBookingCookie } from '@/lib/booking/cookie'
import { runAfter, sendPatientNotice, sendStaffAlert, syncCalendar, loadAppointment } from '@/lib/booking/notices'
import type { BookingFieldError, BookingFormState } from '@/lib/booking/form-types'

const text = (fd: FormData, k: string) => {
  const v = fd.get(k)
  return typeof v === 'string' ? v.trim() : ''
}

const schema = z.object({
  service: z.string().regex(/^[a-z0-9-]{1,80}$/),
  mode: z.enum(['in_clinic', 'video']),
  start: z.iso.datetime(),
  name: z.string().min(2).max(80),
  phone: z.string().min(6).max(24),
  email: z.union([z.literal(''), z.email().max(120)]),
  concern: z.string().max(1000),
  payment: z.enum(['online', 'at_clinic']),
  consent: z.literal(true),
})

/** Public booking: validate, rate-limit, re-check the slot, book, then go to payment or confirmation. */
export async function createBooking(localeArg: Locale, _prev: BookingFormState, fd: FormData): Promise<BookingFormState> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const values = {
    name: text(fd, 'name').slice(0, 80),
    phone: text(fd, 'phone').slice(0, 24),
    email: text(fd, 'email').slice(0, 120),
    concern: text(fd, 'concern').slice(0, 1000),
    payment: text(fd, 'payment'),
    consent: fd.get('consent') === 'on',
  }
  const fail = (s: Omit<BookingFormState, 'values' | 'at'>): BookingFormState => ({ ...s, values, at: Date.now() })

  // Honeypot: real people never fill the hidden "website" field.
  if (text(fd, 'website')) return fail({ error: 'generic' })

  const parsed = schema.safeParse({
    service: text(fd, 'service'),
    mode: text(fd, 'mode'),
    start: text(fd, 'start'),
    ...values,
  })
  if (!parsed.success) {
    const fieldErrors: BookingFormState['fieldErrors'] = {}
    let structural = false
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      if (key === 'name' || key === 'phone' || key === 'email' || key === 'consent' || key === 'payment') {
        fieldErrors[key as BookingFieldError] = key as BookingFieldError
      } else structural = true
    }
    if (structural && Object.keys(fieldErrors).length === 0) return fail({ error: 'slotTaken' })
    return fail({ error: 'invalid', fieldErrors })
  }
  const input = parsed.data
  const phone = normalizePhone(input.phone)
  if (!phone) return fail({ error: 'invalid', fieldErrors: { phone: 'phone' } })

  const guard = await guardPublicForm('booking', {
    max: 6,
    windowSeconds: 600,
    turnstileToken: text(fd, 'cf-turnstile-response') || null,
  })
  if (guard === 'rate_limited') return fail({ error: 'rateLimited' })
  if (guard === 'captcha_failed') return fail({ error: 'captcha' })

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
    name: input.name,
    phone,
    email: input.email || null,
    concern: input.concern || null,
    paymentMode: payment,
    source: 'online',
    locale,
    consent: true,
  })
  if (!result.ok) {
    if (result.error === 'slot_taken') return fail({ error: 'slotTaken' })
    if (result.error === 'payment_not_allowed') return fail({ error: 'invalid', fieldErrors: { payment: 'payment' } })
    if (result.error === 'mode_not_offered' || result.error === 'unavailable') return fail({ error: 'serviceUnavailable' })
    return fail({ error: 'generic' })
  }

  const { appointment, token } = result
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
  if (ctx.appt.status !== 'held' || !allowedPaymentModes(ctx.service, ctx.appt.mode).includes('at_clinic')) {
    redirect(`/${locale}/book/pay?ref=${ref}`)
  }
  const data = db
    .update(appointments)
    .set({ status: 'confirmed', payment_mode: 'at_clinic', hold_expires_at: null })
    .where(and(eq(appointments.id, ctx.appt.id), eq(appointments.status, 'held'), gt(appointments.hold_expires_at, iso())))
    .returning({ id: appointments.id })
    .get()
  if (!data) redirect(`/${locale}/book/pay?ref=${ref}`)
  await audit(null, 'appointment.switch_to_clinic_payment', 'appointment', ctx.appt.id, {
    before: { status: 'held', payment_mode: 'online' },
    after: { status: 'confirmed', payment_mode: 'at_clinic' },
  })
  runAfter('switch-to-clinic', async () => {
    const next = await loadAppointment(ctx.appt.id)
    if (!next) return
    await syncCalendar(next)
    await sendPatientNotice('received', next, { manageToken: token })
    await sendStaffAlert(
      staffText.newBooking({
        ref: next.appt.ref,
        patientName: next.patient.name,
        patientPhone: next.patient.phone,
        serviceName: tx(next.service.name, 'en'),
        startAt: next.appt.start_at,
        source: next.appt.source,
        paymentMode: 'at_clinic',
        feePaise: next.appt.fee_paise,
      }),
      next.appt.id,
    )
  })
  redirect(`/${locale}/book/confirmed?ref=${ref}`)
}
