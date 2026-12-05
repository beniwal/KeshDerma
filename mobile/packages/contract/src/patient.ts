// Copied from src/lib/api/v1/contract by scripts/sync-contract.mjs. Edit the original, then run pnpm contract:sync.
import { z } from 'zod'
import { deviceSchema } from './common'
import type { TokenPair } from './auth'
import type { AppointmentStatus, AvailabilityResponse } from './staff'

/**
 * The patient app's endpoints: sign-in by SMS code (/api/v1/patient/auth/*), the patient's own
 * appointments (/api/v1/patient/*) and the public clinic information (/api/v1/public/*). Text is
 * in the patient's language (their profile, or `?locale=` on public endpoints).
 */
export const LOCALES = ['en', 'hi'] as const
export type Locale = (typeof LOCALES)[number]

const phone = z.string().trim().min(6, 'Enter your mobile number.').max(24)
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/)

// --- Sign-in ---------------------------------------------------------------------------------------

/** Sends a 6-digit code by SMS. Indian mobile numbers only. */
export const otpRequest = z.object({ phone })
export type OtpRequestResponse = { expires_in: number; resend_after: number }

export const otpVerifyRequest = z.object({
  phone,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
  device: deviceSchema,
})

export type PatientProfile = { id: string; name: string; phone: string; email: string | null; locale: Locale }

/** A known number is signed in; a new one gets a 15-minute ticket for register. */
export type OtpVerifyResponse = { status: 'ok'; tokens: TokenPair; patient: PatientProfile } | { status: 'register'; registration_ticket: string }

export const registerRequest = z.object({
  registration_ticket: z.string().min(1),
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email: z.union([z.literal(''), z.email('Enter a valid email.').max(120)]).nullable().optional(),
  locale: z.enum(LOCALES).default('en'),
  device: deviceSchema,
})
export type RegisterResponse = { tokens: TokenPair; patient: PatientProfile }

export const profileUpdateRequest = z
  .object({
    name: z.string().trim().min(2, 'Enter your name.').max(80).optional(),
    email: z.union([z.literal(''), z.email('Enter a valid email.').max(120)]).nullable().optional(),
    locale: z.enum(LOCALES).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' })

// --- Public clinic information -------------------------------------------------------------------

export const localeQuery = z.object({ locale: z.enum(LOCALES).default('en') })

export type ClinicInfo = {
  name: string
  doctor_name: string
  phone: string
  whatsapp: string
  email: string
  /** The postal address, or "Online video consultations" for an online-only practice. */
  address: string
  /** A map link, or the website's contact page (partner centre and medicine store) when online only. */
  map_url: string
  /** No premises to visit: the app hides the address and directions. */
  online_only: boolean
  hours: { days: string; open: string | null; close: string | null }[]
}

export type PaymentChoice = 'online' | 'at_clinic'

export type PublicService = {
  slug: string
  name: string
  description: string | null
  duration_min: number
  fee_paise: number
  modes: ('in_clinic' | 'video')[]
  /** How the patient may pay, per consultation mode. */
  payment_modes: Partial<Record<'in_clinic' | 'video', PaymentChoice[]>>
}

export const publicAvailabilityQuery = z.object({
  locale: z.enum(LOCALES).default('en'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  days: z.coerce.number().int().min(1).max(60).default(21),
})
export type PublicAvailabilityResponse = AvailabilityResponse

// --- The patient's appointments ------------------------------------------------------------------

export type PatientAppointmentSummary = {
  id: string
  ref: string
  start_at: string
  end_at: string
  status: AppointmentStatus
  mode: 'in_clinic' | 'video'
  payment_mode: PaymentChoice
  fee_paise: number
  hold_expires_at: string | null
  service_name: string
  doctor_name: string
}

export type PatientAppointmentDetail = {
  appointment: PatientAppointmentSummary & { concern: string | null; cancelled_at: string | null; cancel_reason: string | null }
  money: { paid_paise: number; refunded_paise: number }
  documents: { id: string; number: string; kind: 'invoice' | 'credit_note'; total_paise: number; issued_at: string; url: string }[]
  /** What the patient can do now (the same rules as the manage link on the website). */
  actions: { pay: boolean; pay_at_clinic: boolean; cancel: boolean; reschedule: boolean }
  policy: { cancel_cutoff_hours: number; reschedule_cutoff_hours: number; refund_percent_now: number }
  /** The website's payment page for this booking (opened in the in-app browser). */
  pay_url: string | null
  /** A calendar file for the appointment. */
  calendar_url: string | null
}

/** Book for the signed-in patient. Send an Idempotency-Key. */
export const patientBookRequest = z.object({
  service: slug,
  mode: z.enum(['in_clinic', 'video']),
  start: z.iso.datetime(),
  payment: z.enum(['online', 'at_clinic']),
  concern: z.string().trim().max(1000).optional(),
  consent: z.literal(true, { error: 'Please agree to the terms and privacy policy.' }),
})
/** status "held" means pay within the hold (pay_url), "confirmed" means booked. */
export type PatientBookResponse = { appointment_id: string; status: AppointmentStatus; hold_expires_at: string | null; pay_url: string | null }

export const patientCancelRequest = z.object({ reason: z.string().trim().max(200).optional() })
export type PatientCancelResponse = { refunded_paise: number; refund_percent: number }

export const patientRescheduleRequest = z.object({ start: z.iso.datetime() })
export type PatientRescheduleResponse = { appointment_id: string }
