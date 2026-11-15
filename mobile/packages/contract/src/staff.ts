// Copied from src/lib/api/v1/contract by scripts/sync-contract.mjs. Edit the original, then run pnpm contract:sync.
import { z } from 'zod'

/**
 * The admin app's day-to-day endpoints (/api/v1/staff/*): requests as zod schemas, responses as
 * types. List endpoints answer `{ data: items, meta: { page, page_size, total, … } }`. Names of
 * services and doctors are in English (the admin is English-only).
 */

// --- Enums (kept equal to the database schema by a unit test) ------------------------------------

export const APPOINTMENT_STATUSES = ['held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired'] as const
export const APPOINTMENT_SOURCES = ['online', 'walk_in', 'phone', 'admin'] as const
export const CONSULT_MODES = ['in_clinic', 'video'] as const
export const PAYMENT_STATUSES = ['created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded', 'cancelled'] as const
export const ENQUIRY_STATUSES = ['new', 'contacted', 'booked', 'closed'] as const
export const TESTIMONIAL_STATUSES = ['pending', 'approved', 'rejected'] as const
export const NOTIFICATION_CHANNELS = ['whatsapp', 'email', 'push', 'sms'] as const
export const NOTIFICATION_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const
export const PAYMENT_METHODS = ['upi', 'card', 'netbanking', 'wallet', 'cash', 'other'] as const
export const PAYMENT_PROVIDERS = ['razorpay', 'cash', 'manual'] as const
export const APPOINTMENT_OPS = ['confirm', 'arrived', 'completed', 'no_show', 'resend'] as const
export const MODERATION_OPS = ['approve', 'reject', 'pending', 'feature', 'unfeature', 'delete'] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  held: 'Awaiting payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

// --- Query helpers -------------------------------------------------------------------------------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.')
const uuid = z.string().regex(/^[0-9a-f-]{36}$/i, 'Not a valid id.')
const queryBool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1')
const page = z.coerce.number().int().min(1).default(1)
const pageSize = (max = 100, def = 30) => z.coerce.number().int().min(1).max(max).default(def)
const search = z.string().trim().max(80).default('')

export type PageMeta = { page: number; page_size: number; total: number }

// --- Dashboard -----------------------------------------------------------------------------------

export type DashboardAppointment = {
  id: string
  ref: string
  start_at: string
  status: AppointmentStatus
  mode: 'in_clinic' | 'video'
  payment_mode: 'online' | 'at_clinic'
  arrived_at: string | null
  patient_name: string
  service_name: string
}

export type DashboardResponse = {
  date: string
  appointments: DashboardAppointment[]
  counts: { upcoming: number; arrived: number; completed: number; new_enquiries: number | null; pending_feedback: number | null }
  /** Only for roles that take payments. */
  money: { today_paise: number; month_paise: number } | null
  alerts: { kind: string; tone: 'danger' | 'gold'; text: string }[]
}

// --- Appointments --------------------------------------------------------------------------------

/** `date` lists one IST day; `from`+`to` (at most 14 days) is the calendar; otherwise `tab`. */
export const appointmentsQuery = z.object({
  tab: z.enum(['today', 'upcoming', 'past', 'all']).default('today'),
  date: isoDate.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  service: uuid.optional(),
  payment: z.enum(['online', 'at_clinic']).optional(),
  source: z.enum(APPOINTMENT_SOURCES).optional(),
  q: search,
  page,
  page_size: pageSize(100, 30),
})

export type AppointmentSummary = {
  id: string
  ref: string
  start_at: string
  end_at: string
  status: AppointmentStatus
  mode: 'in_clinic' | 'video'
  source: string
  payment_mode: 'online' | 'at_clinic'
  fee_paise: number
  arrived_at: string | null
  hold_expires_at: string | null
  concern: string | null
  patient: { id: string; name: string; phone: string }
  service: { id: string; slug: string; name: string } | null
}

export type AppointmentDetailResponse = {
  appointment: AppointmentSummary & {
    locale: 'en' | 'hi'
    internal_notes: string | null
    cancelled_at: string | null
    cancelled_by: string | null
    cancel_reason: string | null
    rescheduled_from: string | null
    moved_to: { id: string; ref: string } | null
    created_at: string
  }
  patient: { id: string; name: string; phone: string; email: string | null }
  service: { id: string; slug: string; name: string; duration_min: number }
  doctor: { id: string; name: string }
  history: { id: string; ref: string; start_at: string; status: AppointmentStatus; service_name: string }[]
  payments: { id: string; amount_paise: number; refunded_paise: number; status: PaymentStatus; method: string | null; provider: string; paid_at: string | null; created_at: string }[]
  messages: { id: string; channel: string; template: string; status: string; error: string | null; recipient: string; created_at: string }[]
  money: { paid_paise: number; refunded_paise: number; net_paid_paise: number; policy_refund_percent: number; policy_refund_paise: number }
  /** The patient's own reschedule/cancel link, while the appointment is live. */
  patient_link: string | null
  /** Which actions apply now (the same rules as the admin panel). */
  actions: { confirm: boolean; arrived: boolean; completed: boolean; no_show: boolean; resend: boolean; reschedule: boolean; cancel: boolean; set_refund_percent: boolean }
}

export const appointmentOpRequest = z.object({
  op: z.enum(APPOINTMENT_OPS),
  /** For "completed": ask the patient for feedback (default yes). */
  request_feedback: z.boolean().optional(),
})

export const cancelAppointmentRequest = z.object({
  reason: z.string().trim().max(300).optional(),
  /** Owner only; others always get the policy refund. */
  refund_percent: z.number().int().min(0).max(100).optional(),
  notify: z.boolean().default(true),
})
export type CancelAppointmentResponse = { message: string; refunded_paise: number; refund_percent: number; refund_failed: boolean }

export const rescheduleAppointmentRequest = z.object({
  start: z.iso.datetime({ message: 'Pick a time.' }),
  notify: z.boolean().default(true),
})
/** Rescheduling creates a new appointment; open it. */
export type RescheduleAppointmentResponse = { appointment_id: string }

export const appointmentNotesRequest = z.object({ internal_notes: z.string().max(4000) })

/** Walk-in or phone booking by the front desk (pay at the clinic). Send an Idempotency-Key. */
export const walkInRequest = z.object({
  service: z.string().regex(/^[a-z0-9-]{1,80}$/, 'Choose a service.'),
  mode: z.enum(CONSULT_MODES).default('in_clinic'),
  start: z.iso.datetime({ message: 'Pick a time.' }),
  name: z.string().trim().min(2, 'Enter the patient name.').max(80),
  phone: z.string().trim().min(6, 'Enter a mobile number.').max(24),
  email: z.union([z.literal(''), z.email('Invalid email.').max(120)]).nullable().optional(),
  concern: z.string().max(1000).nullable().optional(),
  source: z.enum(['walk_in', 'phone']).default('walk_in'),
  locale: z.enum(['en', 'hi']).default('en'),
  enquiry_id: uuid.nullable().optional(),
  notify: z.boolean().default(true),
  arrived: z.boolean().default(false),
})
export type WalkInResponse = { appointment_id: string }

/** Free times under staff rules, for a service (walk-in) or to move an appointment. */
export const availabilityQuery = z
  .object({
    service: z.string().regex(/^[a-z0-9-]{1,80}$/).optional(),
    appointment: uuid.optional(),
    from: isoDate.optional(),
    days: z.coerce.number().int().min(1).max(60).default(14),
  })
  .refine((v) => Boolean(v.service) !== Boolean(v.appointment), { message: 'Give either service or appointment.', path: ['service'] })

export type AvailabilityResponse = {
  service: { slug: string; name: string; duration_min: number }
  days: { date: string; weekday: number; closed: string | null; closed_note: string | null; available_count: number; slots: { start: string; label: string; available: boolean }[] }[]
}

export type ServiceOption = { id: string; slug: string; name: string; duration_min: number; fee_paise: number; modes: ('in_clinic' | 'video')[]; active: boolean; show_online: boolean }

// --- Patients ------------------------------------------------------------------------------------

export const patientsQuery = z.object({ q: search, page, page_size: pageSize(100, 30) })

export type PatientSummary = {
  id: string
  name: string
  phone: string
  email: string | null
  locale: 'en' | 'hi'
  created_at: string
  visits: number
  last_visit_at: string | null
  next_visit_at: string | null
}

export type PatientDetailResponse = {
  patient: { id: string; name: string; phone: string; email: string | null; locale: 'en' | 'hi'; notes: string | null; created_at: string }
  visits: { id: string; ref: string; start_at: string; status: AppointmentStatus; mode: string; source: string; fee_paise: number; payment_mode: string; service_name: string }[]
  payments: { id: string; amount_paise: number; refunded_paise: number; status: PaymentStatus; method: string | null; provider: string; purpose: string; paid_at: string | null; created_at: string }[]
  invoices: { id: string; number: string; kind: string; total_paise: number; issued_at: string }[]
  feedback: { id: string; rating: number | null; body: string | null; status: string; created_at: string }[]
  editable: boolean
}

export const patientUpdateRequest = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(80),
  email: z.union([z.literal(''), z.email('Invalid email.').max(120)]).nullable(),
  locale: z.enum(['en', 'hi']),
  notes: z.string().max(4000).nullable(),
})

// --- Enquiries -----------------------------------------------------------------------------------

export const enquiriesQuery = z.object({
  status: z.enum([...ENQUIRY_STATUSES, 'all']).default('new'),
  q: search,
  page,
  page_size: pageSize(100, 25),
})

export type EnquirySummary = {
  id: string
  name: string
  phone: string
  email: string | null
  concern: string | null
  message: string | null
  preferred_time: string | null
  source_page: string | null
  status: EnquiryStatus
  created_at: string
  assigned_to_name: string | null
}
/** meta also carries `counts` per status, for the tabs. */
export type EnquiriesMeta = PageMeta & { counts: Record<EnquiryStatus, number> }

export type EnquiryDetailResponse = {
  enquiry: EnquirySummary & { locale: 'en' | 'hi'; consent: boolean; notes: string | null; assigned_to: string | null; appointment_id: string | null }
  /** The matching patient record, when this user may open it. */
  patient_id: string | null
  can_edit: boolean
}

export const enquiryUpdateRequest = z
  .object({
    status: z.enum(ENQUIRY_STATUSES).optional(),
    assigned_to: uuid.nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' })

export type StaffMember = { id: string; full_name: string }

// --- Payments ------------------------------------------------------------------------------------

export const paymentsQuery = z.object({
  status: z.enum([...PAYMENT_STATUSES, 'paid', 'all']).default('all'),
  method: z.enum([...PAYMENT_METHODS, 'all']).default('all'),
  provider: z.enum([...PAYMENT_PROVIDERS, 'all']).default('all'),
  from: isoDate.optional(),
  to: isoDate.optional(),
  /** Payment links only. */
  links: queryBool.default(false),
  q: z.string().trim().max(60).default(''),
  page,
  page_size: pageSize(100, 30),
})

export type PaymentSummary = {
  id: string
  created_at: string
  paid_at: string | null
  status: PaymentStatus
  method: string | null
  provider: string
  amount_paise: number
  refunded_paise: number
  purpose: string
  is_link: boolean
  payment_link_url: string | null
  link_expires_at: string | null
  failure_reason: string | null
  receipt_sent: boolean
  appointment: { id: string; ref: string; start_at: string; status: AppointmentStatus } | null
  patient: { id: string; name: string; phone: string } | null
}

export type PaymentDetailResponse = {
  payment: PaymentSummary & { razorpay_order_id: string | null; razorpay_payment_id: string | null; attempts: number }
  refunds: { id: string; amount_paise: number; status: string; reason: string | null; created_at: string }[]
  documents: { id: string; number: string; kind: string; total_paise: number; issued_at: string; refund_id: string | null }[]
  /** Owner only. */
  events: { id: number | string; event: string; received_at: string; processed_at: string | null; error: string | null }[]
  created_by_name: string | null
  actions: { resend_link: boolean; cancel_link: boolean; resend_receipt: boolean }
}

/** At most 93 days. */
export const paymentTotalsQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() })
export type PaymentTotalsResponse = {
  from: string
  to: string
  days: { date: string; count: number; gross_paise: number; refunds_paise: number; net_paise: number; by_method: Record<string, number> }[]
}

/** Record cash, UPI or card taken at the desk against a booking. Send an Idempotency-Key. */
export const deskPaymentRequest = z.object({
  ref: z.string().trim().regex(/^[A-Za-z0-9]{8}$/, 'Booking refs are 8 characters'),
  amount_paise: z.number().int().min(100, 'Enter an amount of at least ₹1'),
  method: z.enum(['cash', 'upi', 'card']),
  note: z.string().trim().max(80).optional(),
})

/** A Razorpay payment link sent to the patient on WhatsApp/email. Send an Idempotency-Key. */
export const paymentLinkRequest = z.object({
  name: z.string().trim().min(2, 'Enter the patient name').max(80),
  phone: z.string().trim().min(6).max(24),
  email: z.union([z.literal(''), z.email('Enter a valid email')]).nullable().optional(),
  amount_paise: z.number().int().min(100, 'Enter an amount of at least ₹1').max(50_000_000, 'Payment links are limited to ₹5,00,000'),
  purpose: z.string().trim().min(3, 'Say what the payment is for').max(120),
  ref: z.string().trim().regex(/^[A-Za-z0-9]{8}$/, 'Booking refs are 8 characters').nullable().optional(),
  expiry_days: z.number().int().min(1).max(30).default(7),
  locale: z.enum(['en', 'hi']).default('en'),
})
export type PaymentCreatedResponse = { payment_id: string }

export type InvoiceUrlResponse = { url: string; expires_in: number }

// --- Feedback ------------------------------------------------------------------------------------

export const feedbackQuery = z.object({ status: z.enum(TESTIMONIAL_STATUSES).default('pending'), page, page_size: pageSize(50, 20) })

export type FeedbackItem = {
  id: string
  patient_name: string | null
  display_name: string
  city: string | null
  rating: number | null
  body: string | null
  locale: string
  youtube_id: string | null
  brand: string
  source: string
  publish_consent: boolean
  status: (typeof TESTIMONIAL_STATUSES)[number]
  featured: boolean
  is_sample: boolean
  created_at: string
  appointment: { id: string; ref: string } | null
}
export type FeedbackMeta = PageMeta & { counts: Record<(typeof TESTIMONIAL_STATUSES)[number], number> }

export const moderateRequest = z.object({ op: z.enum(MODERATION_OPS) })

// --- Messages log --------------------------------------------------------------------------------

export const notificationsQuery = z.object({
  channel: z.enum(NOTIFICATION_CHANNELS).optional(),
  status: z.enum(NOTIFICATION_STATUSES).optional(),
  template: z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
  q: z.string().trim().max(60).default(''),
  page,
  page_size: pageSize(100, 40),
})

export type NotificationItem = {
  id: string
  channel: string
  template: string
  recipient: string
  status: string
  error: string | null
  attempts: number
  appointment_id: string | null
  payment_id: string | null
  created_at: string
  updated_at: string
  /** Template parameters, with link tokens masked. */
  payload: Record<string, unknown>
}
export type NotificationsMeta = PageMeta & { failed_this_week: number; can_retry: boolean }

/** Any action that just reports what happened. */
export type MessageResponse = { message: string }
