/**
 * KeshDerma database schema (SQLite through Drizzle).
 *
 * Conventions:
 * - Property names are the column names (snake_case), so rows have the same shape everywhere.
 * - Ids are UUID strings. Timestamps are UTC ISO strings ("2026-11-14T04:30:00.000Z"): always
 *   write them with `new Date(...).toISOString()` (or `iso()` from ./time) so they compare and sort
 *   as text. Dates are "YYYY-MM-DD" and times "HH:MM:SS".
 * - Text in both languages is JSON `{"en": "...", "hi": "..."}`; lists are JSON arrays.
 * - The clinic operates in Asia/Kolkata (UTC+05:30, no DST).
 *
 * Integrity rules that need more than a column type (no double booking, consent before publishing,
 * one invoice per payment) live in the migrations as triggers, CHECK constraints and partial unique
 * indexes. Multi-row operations (booking, refunds, document numbers) are in ./procedures.ts.
 */
import { relations, sql, type AnyColumn } from 'drizzle-orm'
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

// ---------------------------------------------------------------------------
// Column helpers
// ---------------------------------------------------------------------------
const UUID_SQL = sql`(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))`
const NOW_SQL = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

const uuid = (name: string) => text(name)
const id = () => text('id').primaryKey().default(UUID_SQL)
const ts = (name: string) => text(name)
const createdAt = () => text('created_at').notNull().default(NOW_SQL)
const updatedAt = () =>
  text('updated_at')
    .notNull()
    .default(NOW_SQL)
    .$onUpdate(() => new Date().toISOString())
const bool = (name: string) => integer(name, { mode: 'boolean' })
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>()

/** Lower-case words joined by single hyphens (Postgres: '^[a-z0-9]+(-[a-z0-9]+)*$'). */
const slugCheck = (col: AnyColumn) =>
  sql`${col} <> '' and ${col} not glob '*[^a-z0-9-]*' and ${col} not like '-%' and ${col} not like '%-' and ${col} not like '%--%'`

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]
/** Text in both languages. */
export type I18n = { en: string; hi?: string } & Record<string, string | undefined>

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const STAFF_ROLES = ['owner', 'doctor', 'reception', 'editor'] as const
export type StaffRoleName = (typeof STAFF_ROLES)[number]
export const BRAND_LINES = ['kesh', 'derma', 'both'] as const
export const CONSULT_MODES = ['in_clinic', 'video'] as const
export const APPOINTMENT_STATUSES = ['held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired'] as const
export const APPOINTMENT_SOURCES = ['online', 'walk_in', 'phone', 'admin'] as const
export const PAYMENT_MODES = ['online', 'at_clinic'] as const
export const PAYMENT_STATUSES = ['created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded', 'cancelled'] as const
export const PAGE_TYPES = ['condition', 'treatment', 'service'] as const
export const CONTENT_STATUSES = ['draft', 'scheduled', 'published', 'archived'] as const
export const ENQUIRY_STATUSES = ['new', 'contacted', 'booked', 'closed'] as const
/** callback: the call-back form. booking: details a patient gave as the first step of online booking. */
export const ENQUIRY_KINDS = ['callback', 'booking'] as const
export const NOTIFICATION_CHANNELS = ['whatsapp', 'email', 'push', 'sms'] as const
export const NOTIFICATION_STATUSES = ['queued', 'sent', 'delivered', 'read', 'failed', 'skipped'] as const
export const APP_SUBJECTS = ['staff', 'patient'] as const
export const APP_NAMES = ['admin', 'patient'] as const
export const APP_PLATFORMS = ['ios', 'android', 'other'] as const
const LOCALES = ['en', 'hi'] as const

// ---------------------------------------------------------------------------
// Sign-in: users, one-time tokens (invites and password resets)
// ---------------------------------------------------------------------------
export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  // Null until the invited person chooses a password.
  password_hash: text('password_hash'),
  // Sessions issued before this moment are rejected (set on every password change).
  password_changed_at: ts('password_changed_at'),
  // Two-factor (TOTP, RFC 6238). The pending secret is the one being enrolled, shown as a QR code.
  totp_secret: text('totp_secret'),
  totp_pending_secret: text('totp_pending_secret'),
  totp_confirmed_at: ts('totp_confirmed_at'),
  // Last 30-second step accepted, so a code can't be used twice.
  totp_last_step: integer('totp_last_step'),
  last_sign_in_at: ts('last_sign_in_at'),
  created_at: createdAt(),
  updated_at: updatedAt(),
})

/** Single-use links: staff invitations and password resets. Only a SHA-256 hash of the token is stored. */
export const auth_tokens = sqliteTable('auth_tokens', {
  id: id(),
  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  purpose: text('purpose', { enum: ['invite', 'reset'] }).notNull(),
  token_hash: text('token_hash').notNull().unique(),
  expires_at: ts('expires_at').notNull(),
  used_at: ts('used_at'),
  created_at: createdAt(),
})

// ---------------------------------------------------------------------------
// Doctors and staff
// ---------------------------------------------------------------------------
export const doctors = sqliteTable(
  'doctors',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    name: json<I18n>('name').notNull(),
    title: json<I18n | null>('title'),
    bio: json<I18n | null>('bio'),
    qualifications: json<string[]>('qualifications').notNull().default(sql`'[]'`),
    registration_no: text('registration_no'),
    photo_url: text('photo_url'),
    years_experience: integer('years_experience'),
    languages: json<string[]>('languages').notNull().default(sql`'["English","Hindi"]'`),
    google_calendar_id: text('google_calendar_id'),
    buffer_min: integer('buffer_min').notNull().default(5),
    lead_time_min: integer('lead_time_min').notNull().default(120),
    horizon_days: integer('horizon_days').notNull().default(30),
    daily_cap: integer('daily_cap'),
    active: bool('active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    check('doctors_booking_limits', sql`${t.buffer_min} >= 0 and ${t.lead_time_min} >= 0 and ${t.horizon_days} between 1 and 180 and (${t.daily_cap} is null or ${t.daily_cap} > 0)`),
  ],
)

export const staff = sqliteTable('staff', {
  user_id: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  full_name: text('full_name').notNull(),
  email: text('email').notNull(),
  role: text('role', { enum: STAFF_ROLES }).notNull(),
  doctor_id: uuid('doctor_id').references(() => doctors.id, { onDelete: 'set null' }),
  active: bool('active').notNull().default(true),
  created_at: createdAt(),
  updated_at: updatedAt(),
})

// ---------------------------------------------------------------------------
// Services and availability
// ---------------------------------------------------------------------------
export const services = sqliteTable(
  'services',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    name: json<I18n>('name').notNull(),
    description: json<I18n | null>('description'),
    duration_min: integer('duration_min').notNull().default(20),
    fee_paise: integer('fee_paise').notNull().default(0),
    modes: json<(typeof CONSULT_MODES)[number][]>('modes').notNull().default(sql`'["in_clinic"]'`),
    payment_options: text('payment_options', { enum: ['online', 'at_clinic', 'both'] }).notNull().default('both'),
    sac_code: text('sac_code').notNull().default('999312'),
    gst_rate: real('gst_rate').notNull().default(0),
    brand: text('brand', { enum: BRAND_LINES }).notNull().default('both'),
    show_online: bool('show_online').notNull().default(true),
    active: bool('active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [check('services_limits', sql`${t.duration_min} between 5 and 240 and ${t.fee_paise} >= 0 and ${t.gst_rate} between 0 and 28`)],
)

/** Weekly sessions. Several rows per weekday model breaks (e.g. 10:00-13:30 and 17:00-20:00). */
export const availability_rules = sqliteTable(
  'availability_rules',
  {
    id: id(),
    doctor_id: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(), // 0 = Sunday (matches JS getDay)
    start_time: text('start_time').notNull(),
    end_time: text('end_time').notNull(),
    slot_minutes: integer('slot_minutes').notNull().default(20),
    active: bool('active').notNull().default(true),
    created_at: createdAt(),
  },
  (t) => [
    index('availability_rules_doctor_idx').on(t.doctor_id, t.weekday),
    check('availability_rules_order', sql`${t.end_time} > ${t.start_time}`),
    check('availability_rules_limits', sql`${t.weekday} between 0 and 6 and ${t.slot_minutes} between 5 and 240`),
  ],
)

/** Holidays and leave. doctor_id null = whole clinic closed. */
export const time_off = sqliteTable(
  'time_off',
  {
    id: id(),
    doctor_id: uuid('doctor_id').references(() => doctors.id, { onDelete: 'cascade' }),
    starts_at: ts('starts_at').notNull(),
    ends_at: ts('ends_at').notNull(),
    reason: text('reason'),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
  },
  (t) => [index('time_off_range_idx').on(t.starts_at, t.ends_at), check('time_off_order', sql`${t.ends_at} > ${t.starts_at}`)],
)

// ---------------------------------------------------------------------------
// Patients and appointments
// ---------------------------------------------------------------------------
export const patients = sqliteTable(
  'patients',
  {
    id: id(),
    phone: text('phone').notNull().unique(), // E.164, e.g. +919876543210
    name: text('name').notNull(),
    email: text('email'),
    notes: text('notes'),
    locale: text('locale', { enum: LOCALES }).notNull().default('en'),
    // Set when the patient deleted their app account: name and email are cleared and the phone is
    // replaced by a "+999…" placeholder, while visits, payments and invoices stay (records the
    // clinic must keep). The real number can then sign up again as a new patient.
    deleted_at: ts('deleted_at'),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    // E.164 (Postgres: '^\+[1-9][0-9]{7,14}$').
    check('patients_phone_e164', sql`${t.phone} glob '+[1-9]*' and substr(${t.phone}, 2) not glob '*[^0-9]*' and length(${t.phone}) between 9 and 16`),
  ],
)

export const appointments = sqliteTable(
  'appointments',
  {
    id: id(),
    ref: text('ref').notNull().unique().default(sql`(upper(hex(randomblob(4))))`),
    doctor_id: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id),
    service_id: uuid('service_id')
      .notNull()
      .references(() => services.id),
    patient_id: uuid('patient_id')
      .notNull()
      .references(() => patients.id),
    mode: text('mode', { enum: CONSULT_MODES }).notNull().default('in_clinic'),
    start_at: ts('start_at').notNull(),
    end_at: ts('end_at').notNull(),
    // end_at + the doctor's buffer; the no-overlap trigger compares this.
    block_end: ts('block_end').notNull(),
    status: text('status', { enum: APPOINTMENT_STATUSES }).notNull().default('held'),
    hold_expires_at: ts('hold_expires_at'),
    source: text('source', { enum: APPOINTMENT_SOURCES }).notNull().default('online'),
    payment_mode: text('payment_mode', { enum: PAYMENT_MODES }).notNull().default('at_clinic'),
    fee_paise: integer('fee_paise').notNull().default(0),
    concern: text('concern'),
    // Intake from the public booking form: treatment tried so far, and photos of the concern
    // (private storage paths, e.g. intake/<appointment id>/1.webp; never public).
    previous_treatment: text('previous_treatment'),
    intake_photos: json<string[]>('intake_photos').notNull().default(sql`'[]'`),
    internal_notes: text('internal_notes'),
    manage_token_hash: text('manage_token_hash').unique(),
    google_event_id: text('google_event_id'),
    reminder_24h_sent_at: ts('reminder_24h_sent_at'),
    reminder_2h_sent_at: ts('reminder_2h_sent_at'),
    feedback_requested_at: ts('feedback_requested_at'),
    rescheduled_from: uuid('rescheduled_from'),
    arrived_at: ts('arrived_at'),
    completed_at: ts('completed_at'),
    cancelled_at: ts('cancelled_at'),
    cancelled_by: text('cancelled_by', { enum: ['patient', 'staff', 'system'] }),
    cancel_reason: text('cancel_reason'),
    locale: text('locale', { enum: LOCALES }).notNull().default('en'),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    index('appointments_start_idx').on(t.start_at),
    index('appointments_patient_idx').on(t.patient_id),
    index('appointments_status_idx').on(t.status, t.hold_expires_at),
    index('appointments_doctor_idx').on(t.doctor_id, t.start_at),
    check('appointments_order', sql`${t.end_at} > ${t.start_at} and ${t.block_end} >= ${t.end_at}`),
  ],
)

// ---------------------------------------------------------------------------
// Payments, refunds, invoices
// ---------------------------------------------------------------------------
export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    appointment_id: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    patient_id: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
    purpose: text('purpose').notNull().default('Consultation'),
    amount_paise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status', { enum: PAYMENT_STATUSES }).notNull().default('created'),
    method: text('method'),
    provider: text('provider', { enum: ['razorpay', 'cash', 'manual'] }).notNull().default('razorpay'),
    razorpay_order_id: text('razorpay_order_id').unique(),
    razorpay_payment_id: text('razorpay_payment_id').unique(),
    razorpay_payment_link_id: text('razorpay_payment_link_id').unique(),
    payment_link_url: text('payment_link_url'),
    refunded_paise: integer('refunded_paise').notNull().default(0),
    failure_reason: text('failure_reason'),
    attempts: integer('attempts').notNull().default(0),
    paid_at: ts('paid_at'),
    receipt_sent_at: ts('receipt_sent_at'),
    link_expires_at: ts('link_expires_at'),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    index('payments_appointment_idx').on(t.appointment_id),
    index('payments_created_idx').on(t.created_at),
    index('payments_paid_idx').on(t.paid_at),
    index('payments_status_idx').on(t.status, t.created_at),
    check('payments_amount', sql`${t.amount_paise} > 0 and ${t.refunded_paise} >= 0`),
  ],
)

/** Raw Razorpay webhook events, keyed by x-razorpay-event-id so each event is applied once. */
export const payment_events = sqliteTable('payment_events', {
  id: text('id').primaryKey(),
  event: text('event').notNull(),
  payload: json<Json>('payload').notNull(),
  received_at: ts('received_at').notNull().default(NOW_SQL),
  processed_at: ts('processed_at'),
  error: text('error'),
})

export const refunds = sqliteTable(
  'refunds',
  {
    id: id(),
    payment_id: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    amount_paise: integer('amount_paise').notNull(),
    razorpay_refund_id: text('razorpay_refund_id').unique(),
    status: text('status').notNull().default('pending'),
    reason: text('reason'),
    processed_at: ts('processed_at'),
    notified_at: ts('notified_at'),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
  },
  (t) => [index('refunds_payment_idx').on(t.payment_id), index('refunds_created_idx').on(t.created_at), check('refunds_amount', sql`${t.amount_paise} > 0`)],
)

export const document_counters = sqliteTable(
  'document_counters',
  {
    series: text('series').notNull(),
    fy: text('fy').notNull(),
    last_no: integer('last_no').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.series, t.fy] })],
)

export type InvoiceParty = Record<string, Json | undefined>
export type InvoiceLine = Record<string, Json | undefined>

export const invoices = sqliteTable(
  'invoices',
  {
    id: id(),
    number: text('number').notNull().unique(),
    series: text('series').notNull(),
    fy: text('fy').notNull(),
    seq: integer('seq').notNull(),
    kind: text('kind', { enum: ['invoice', 'credit_note'] }).notNull().default('invoice'),
    original_invoice_id: uuid('original_invoice_id'),
    payment_id: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    refund_id: uuid('refund_id').references(() => refunds.id, { onDelete: 'set null' }),
    appointment_id: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    patient_id: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
    seller: json<InvoiceParty>('seller').notNull(),
    bill_to: json<InvoiceParty>('bill_to').notNull(),
    place_of_supply: text('place_of_supply'),
    line_items: json<InvoiceLine[]>('line_items').notNull(),
    subtotal_paise: integer('subtotal_paise').notNull(),
    cgst_paise: integer('cgst_paise').notNull().default(0),
    sgst_paise: integer('sgst_paise').notNull().default(0),
    igst_paise: integer('igst_paise').notNull().default(0),
    total_paise: integer('total_paise').notNull(),
    pdf_path: text('pdf_path'),
    issued_at: ts('issued_at').notNull().default(NOW_SQL),
  },
  (t) => [
    uniqueIndex('invoices_series_seq').on(t.series, t.fy, t.seq),
    index('invoices_payment_idx').on(t.payment_id),
    // One invoice per payment and one credit note per refund, even if a webhook is replayed.
    uniqueIndex('invoices_one_per_payment').on(t.payment_id).where(sql`kind = 'invoice' and payment_id is not null`),
    uniqueIndex('invoices_one_per_refund').on(t.refund_id).where(sql`kind = 'credit_note' and refund_id is not null`),
  ],
)

// ---------------------------------------------------------------------------
// Content: pages, blog, media
// ---------------------------------------------------------------------------
export const content_pages = sqliteTable(
  'content_pages',
  {
    id: id(),
    type: text('type', { enum: PAGE_TYPES }).notNull(),
    slug: text('slug').notNull(),
    locale: text('locale', { enum: LOCALES }).notNull(),
    translation_group: uuid('translation_group').notNull().default(UUID_SQL),
    brand: text('brand', { enum: BRAND_LINES }).notNull().default('both'),
    title: text('title').notNull(),
    headline: text('headline'),
    summary: text('summary'),
    body: json<Json>('body').notNull().default(sql`'{}'`),
    icon: text('icon'),
    hero_image: text('hero_image'),
    related_slugs: json<string[]>('related_slugs').notNull().default(sql`'[]'`),
    seo_title: text('seo_title'),
    seo_description: text('seo_description'),
    seo_keywords: text('seo_keywords'), // comma-separated search phrases for the keywords meta tag
    status: text('status', { enum: ['draft', 'published'] }).notNull().default('draft'),
    needs_review: bool('needs_review').notNull().default(true),
    reviewed_by: uuid('reviewed_by').references(() => doctors.id, { onDelete: 'set null' }),
    reviewed_at: ts('reviewed_at'),
    sort: integer('sort').notNull().default(0),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [uniqueIndex('content_pages_type_slug_locale').on(t.type, t.slug, t.locale), check('content_pages_slug', slugCheck(t.slug))],
)

export const blog_categories = sqliteTable(
  'blog_categories',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    name: json<I18n>('name').notNull(),
    description: json<I18n | null>('description'),
    brand: text('brand', { enum: BRAND_LINES }).notNull().default('both'),
    sort: integer('sort').notNull().default(0),
    created_at: createdAt(),
  },
  (t) => [check('blog_categories_slug', slugCheck(t.slug))],
)

export const blog_posts = sqliteTable(
  'blog_posts',
  {
    id: id(),
    slug: text('slug').notNull(),
    locale: text('locale', { enum: LOCALES }).notNull(),
    translation_group: uuid('translation_group').notNull().default(UUID_SQL),
    title: text('title').notNull(),
    excerpt: text('excerpt'),
    cover_image: text('cover_image'),
    cover_alt: text('cover_alt'),
    content: json<Json | null>('content'), // Tiptap JSON document
    content_html: text('content_html'), // rendered HTML cache
    content_text: text('content_text'), // plain text for search and read time
    toc: json<Json>('toc').notNull().default(sql`'[]'`),
    faqs: json<Json>('faqs').notNull().default(sql`'[]'`),
    reading_minutes: integer('reading_minutes').notNull().default(1),
    author_id: uuid('author_id').references(() => doctors.id, { onDelete: 'set null' }),
    reviewed_by: uuid('reviewed_by').references(() => doctors.id, { onDelete: 'set null' }),
    reviewed_at: text('reviewed_at'), // date
    status: text('status', { enum: CONTENT_STATUSES }).notNull().default('draft'),
    published_at: ts('published_at'),
    seo_title: text('seo_title'),
    seo_description: text('seo_description'),
    seo_keywords: text('seo_keywords'), // comma-separated search phrases for the keywords meta tag
    tags: json<string[]>('tags').notNull().default(sql`'[]'`),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    uniqueIndex('blog_posts_slug_locale').on(t.slug, t.locale),
    index('blog_posts_published_idx').on(t.locale, t.status, t.published_at),
    check('blog_posts_slug', slugCheck(t.slug)),
  ],
)

export const blog_post_categories = sqliteTable(
  'blog_post_categories',
  {
    post_id: uuid('post_id')
      .notNull()
      .references(() => blog_posts.id, { onDelete: 'cascade' }),
    category_id: uuid('category_id')
      .notNull()
      .references(() => blog_categories.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.post_id, t.category_id] })],
)

export const media = sqliteTable('media', {
  id: id(),
  path: text('path').notNull().unique(),
  url: text('url').notNull(),
  width: integer('width'),
  height: integer('height'),
  alt: json<I18n>('alt').notNull().default(sql`'{}'`),
  caption: json<I18n>('caption').notNull().default(sql`'{}'`),
  album: text('album', { enum: ['clinic', 'events', 'blog', 'general'] }).notNull().default('general'),
  in_gallery: bool('in_gallery').notNull().default(false),
  sort: integer('sort').notNull().default(0),
  created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  created_at: createdAt(),
})

// ---------------------------------------------------------------------------
// Feedback: testimonials, Google review snapshots, before/after cases
// ---------------------------------------------------------------------------
export const testimonials = sqliteTable(
  'testimonials',
  {
    id: id(),
    patient_name: text('patient_name').notNull(),
    display_name: text('display_name').notNull(),
    city: text('city'),
    rating: integer('rating'),
    body: text('body'),
    locale: text('locale', { enum: LOCALES }).notNull().default('en'),
    youtube_id: text('youtube_id'),
    condition_slug: text('condition_slug'),
    brand: text('brand', { enum: BRAND_LINES }).notNull().default('both'),
    source: text('source', { enum: ['admin', 'feedback_form'] }).notNull().default('admin'),
    publish_consent: bool('publish_consent').notNull().default(false),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    featured: bool('featured').notNull().default(false),
    is_sample: bool('is_sample').notNull().default(false),
    patient_id: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
    appointment_id: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    approved_by: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approved_at: ts('approved_at'),
    created_at: createdAt(),
  },
  (t) => [
    index('testimonials_status_idx').on(t.status, t.featured),
    // Only testimonials the patient agreed to publish can be approved.
    check('testimonials_approved_requires_consent', sql`${t.status} <> 'approved' or ${t.publish_consent}`),
    check('testimonials_has_content', sql`${t.body} is not null or ${t.youtube_id} is not null or ${t.rating} is not null`),
    check('testimonials_rating', sql`${t.rating} is null or ${t.rating} between 1 and 5`),
    // An 11-character YouTube video id (Postgres: '^[A-Za-z0-9_-]{11}$').
    check('testimonials_youtube_id', sql`${t.youtube_id} is null or (length(${t.youtube_id}) = 11 and ${t.youtube_id} not glob '*[^A-Za-z0-9_-]*')`),
  ],
)

export type GoogleReview = Record<string, Json | undefined>

export const google_review_snapshots = sqliteTable('google_review_snapshots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  fetched_at: ts('fetched_at').notNull().default(NOW_SQL),
  rating: real('rating'),
  total: integer('total'),
  reviews: json<GoogleReview[]>('reviews').notNull().default(sql`'[]'`),
  place_url: text('place_url'),
  error: text('error'),
})

export const results_cases = sqliteTable(
  'results_cases',
  {
    id: id(),
    brand: text('brand', { enum: BRAND_LINES }).notNull(),
    condition_slug: text('condition_slug'),
    title: json<I18n>('title').notNull(),
    summary: json<I18n>('summary').notNull().default(sql`'{}'`),
    duration_weeks: integer('duration_weeks'),
    before_private_path: text('before_private_path'),
    after_private_path: text('after_private_path'),
    before_public_url: text('before_public_url'),
    after_public_url: text('after_public_url'),
    consent_on_file: bool('consent_on_file').notNull().default(false),
    consent_date: text('consent_date'), // date
    consent_scope: json<string[]>('consent_scope').notNull().default(sql`'[]'`),
    consent_doc_path: text('consent_doc_path'),
    consent_withdrawn_at: ts('consent_withdrawn_at'),
    published: bool('published').notNull().default(false),
    published_at: ts('published_at'),
    sort: integer('sort').notNull().default(0),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [
    check('results_duration', sql`${t.duration_weeks} is null or ${t.duration_weeks} > 0`),
    // A case can only be public with written consent on file that covers the website and was not withdrawn.
    check(
      'results_publish_requires_consent',
      sql`not ${t.published} or (
        ${t.consent_on_file}
        and ${t.consent_date} is not null
        and ${t.consent_doc_path} is not null
        and ${t.consent_withdrawn_at} is null
        and instr(${t.consent_scope}, '"website"') > 0
        and ${t.before_public_url} is not null
        and ${t.after_public_url} is not null
      )`,
    ),
  ],
)

// ---------------------------------------------------------------------------
// Enquiries, notifications, settings, audit, rate limits
// ---------------------------------------------------------------------------
export const enquiries = sqliteTable(
  'enquiries',
  {
    id: id(),
    kind: text('kind', { enum: ENQUIRY_KINDS }).notNull().default('callback'),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    concern: text('concern'),
    message: text('message'),
    previous_treatment: text('previous_treatment'),
    /** Private storage paths of photos attached on the booking form. */
    intake_photos: json<string[]>('intake_photos').notNull().default(sql`'[]'`),
    /** When staff were alerted that this booking was left unfinished. */
    followup_alerted_at: text('followup_alerted_at'),
    preferred_time: text('preferred_time'),
    source_page: text('source_page'),
    status: text('status', { enum: ENQUIRY_STATUSES }).notNull().default('new'),
    assigned_to: uuid('assigned_to').references(() => staff.user_id, { onDelete: 'set null' }),
    notes: text('notes'),
    appointment_id: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    consent: bool('consent').notNull().default(false),
    locale: text('locale', { enum: LOCALES }).notNull().default('en'),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [index('enquiries_status_idx').on(t.status, t.created_at), index('enquiries_appointment_idx').on(t.appointment_id)],
)

export const notification_log = sqliteTable(
  'notification_log',
  {
    id: id(),
    channel: text('channel', { enum: NOTIFICATION_CHANNELS }).notNull(),
    template: text('template').notNull(),
    recipient: text('recipient').notNull(),
    appointment_id: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    payment_id: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    status: text('status', { enum: NOTIFICATION_STATUSES }).notNull().default('queued'),
    provider_message_id: text('provider_message_id').unique(),
    error: text('error'),
    payload: json<Json>('payload').notNull().default(sql`'{}'`),
    attempts: integer('attempts').notNull().default(0),
    created_at: createdAt(),
    updated_at: updatedAt(),
  },
  (t) => [index('notification_log_created_idx').on(t.created_at), index('notification_log_appt_idx').on(t.appointment_id)],
)

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: json<Json>('value').notNull(),
  updated_by: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updated_at: updatedAt(),
})

/**
 * Website text edited in admin, laid over the message files in src/messages. One row per edited
 * string or list, keyed by its dotted path in the dictionary (e.g. "home.hero.title"). A string
 * that matches the message file again is deleted rather than stored.
 */
export const site_text = sqliteTable(
  'site_text',
  {
    locale: text('locale', { enum: ['en', 'hi'] }).notNull(),
    key: text('key').notNull(),
    value: json<Json>('value').notNull(),
    updated_by: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updated_at: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.locale, t.key] })],
)

export const audit_log = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actor_id: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actor_email: text('actor_email'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entity_id: text('entity_id'),
    before: json<Json | null>('before'),
    after: json<Json | null>('after'),
    created_at: createdAt(),
  },
  (t) => [index('audit_log_created_idx').on(t.created_at), index('audit_log_entity_idx').on(t.entity, t.entity_id)],
)

export const rate_limits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  window_start: ts('window_start').notNull().default(NOW_SQL),
  hits: integer('hits').notNull().default(0),
})

// ---------------------------------------------------------------------------
// Mobile apps (/api/v1): signed-in devices and idempotent requests
// ---------------------------------------------------------------------------

/**
 * One row per signed-in app install: a staff member in the admin app or a patient in the patient
 * app. Only a SHA-256 hash of the refresh token is stored; it rotates on every refresh, and the
 * previous hash is kept so a replayed old token can be recognised (src/lib/auth/app-sessions.ts).
 */
export const app_sessions = sqliteTable(
  'app_sessions',
  {
    id: id(),
    subject_type: text('subject_type', { enum: APP_SUBJECTS }).notNull(),
    user_id: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    patient_id: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
    // Whether this session passed two-factor (staff only; patients are always aal1).
    aal: text('aal', { enum: ['aal1', 'aal2'] }).notNull().default('aal1'),
    refresh_hash: text('refresh_hash').notNull().unique(),
    prev_refresh_hash: text('prev_refresh_hash'),
    refreshed_at: ts('refreshed_at').notNull().default(NOW_SQL),
    app: text('app', { enum: APP_NAMES }).notNull(),
    install_id: text('install_id').notNull(),
    device_name: text('device_name'),
    platform: text('platform', { enum: APP_PLATFORMS }).notNull(),
    app_version: text('app_version'),
    push_token: text('push_token'),
    push_enabled: bool('push_enabled').notNull().default(true),
    push_prefs: json<Record<string, boolean>>('push_prefs').notNull().default(sql`'{}'`),
    created_at: createdAt(),
    last_used_at: ts('last_used_at').notNull().default(NOW_SQL),
    expires_at: ts('expires_at').notNull(),
    revoked_at: ts('revoked_at'),
    revoked_reason: text('revoked_reason'),
  },
  (t) => [
    check(
      'app_sessions_subject',
      sql`(${t.subject_type} = 'staff' and ${t.user_id} is not null and ${t.patient_id} is null) or (${t.subject_type} = 'patient' and ${t.patient_id} is not null and ${t.user_id} is null)`,
    ),
    index('app_sessions_user_idx').on(t.user_id),
    index('app_sessions_patient_idx').on(t.patient_id),
    index('app_sessions_prev_refresh_idx').on(t.prev_refresh_hash),
    // One live session per app install, and a push token belongs to one live session.
    uniqueIndex('app_sessions_install_live').on(t.app, t.install_id).where(sql`${t.revoked_at} is null`),
    uniqueIndex('app_sessions_push_token_live').on(t.push_token).where(sql`${t.revoked_at} is null`),
  ],
)

/**
 * Sign-in codes sent by SMS to patients (the patient app). Only an HMAC of the code is stored; a
 * code works once, for 10 minutes, with at most 5 tries (src/lib/patients/otp.ts).
 */
export const otp_challenges = sqliteTable(
  'otp_challenges',
  {
    id: id(),
    phone: text('phone').notNull(),
    code_hash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expires_at: ts('expires_at').notNull(),
    consumed_at: ts('consumed_at'),
    install_id: text('install_id'),
    created_at: createdAt(),
  },
  (t) => [index('otp_challenges_phone_idx').on(t.phone, t.created_at)],
)

/**
 * Responses to app requests sent with an Idempotency-Key, so a retried booking or payment is not
 * applied twice. A row with no status is still in progress. Purged after a day.
 */
export const api_idempotency = sqliteTable(
  'api_idempotency',
  {
    subject: text('subject').notNull(),
    key: text('key').notNull(),
    request_hash: text('request_hash').notNull(),
    status: integer('status'),
    response: text('response'),
    created_at: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.subject, t.key] }), index('api_idempotency_created_idx').on(t.created_at)],
)

// ---------------------------------------------------------------------------
// Relations (for db.query.<table>.findMany({ with: … }))
// ---------------------------------------------------------------------------
export const usersRelations = relations(users, ({ one }) => ({
  staff: one(staff, { fields: [users.id], references: [staff.user_id] }),
}))

export const staffRelations = relations(staff, ({ one }) => ({
  user: one(users, { fields: [staff.user_id], references: [users.id] }),
  doctor: one(doctors, { fields: [staff.doctor_id], references: [doctors.id] }),
}))

export const doctorsRelations = relations(doctors, ({ many }) => ({
  availability_rules: many(availability_rules),
  appointments: many(appointments),
}))

export const availabilityRulesRelations = relations(availability_rules, ({ one }) => ({
  doctor: one(doctors, { fields: [availability_rules.doctor_id], references: [doctors.id] }),
}))

export const patientsRelations = relations(patients, ({ many }) => ({
  appointments: many(appointments),
  payments: many(payments),
}))

export const servicesRelations = relations(services, ({ many }) => ({
  appointments: many(appointments),
}))

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  patient: one(patients, { fields: [appointments.patient_id], references: [patients.id] }),
  service: one(services, { fields: [appointments.service_id], references: [services.id] }),
  doctor: one(doctors, { fields: [appointments.doctor_id], references: [doctors.id] }),
  payments: many(payments),
  invoices: many(invoices),
}))

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  appointment: one(appointments, { fields: [payments.appointment_id], references: [appointments.id] }),
  patient: one(patients, { fields: [payments.patient_id], references: [patients.id] }),
  refunds: many(refunds),
  invoices: many(invoices),
}))

export const refundsRelations = relations(refunds, ({ one }) => ({
  payment: one(payments, { fields: [refunds.payment_id], references: [payments.id] }),
}))

export const invoicesRelations = relations(invoices, ({ one }) => ({
  payment: one(payments, { fields: [invoices.payment_id], references: [payments.id] }),
  refund: one(refunds, { fields: [invoices.refund_id], references: [refunds.id] }),
  appointment: one(appointments, { fields: [invoices.appointment_id], references: [appointments.id] }),
  patient: one(patients, { fields: [invoices.patient_id], references: [patients.id] }),
}))

export const blogPostsRelations = relations(blog_posts, ({ many, one }) => ({
  blog_post_categories: many(blog_post_categories),
  author: one(doctors, { fields: [blog_posts.author_id], references: [doctors.id] }),
}))

export const blogCategoriesRelations = relations(blog_categories, ({ many }) => ({
  blog_post_categories: many(blog_post_categories),
}))

export const blogPostCategoriesRelations = relations(blog_post_categories, ({ one }) => ({
  post: one(blog_posts, { fields: [blog_post_categories.post_id], references: [blog_posts.id] }),
  category: one(blog_categories, { fields: [blog_post_categories.category_id], references: [blog_categories.id] }),
}))

export const testimonialsRelations = relations(testimonials, ({ one }) => ({
  patient: one(patients, { fields: [testimonials.patient_id], references: [patients.id] }),
  appointment: one(appointments, { fields: [testimonials.appointment_id], references: [appointments.id] }),
}))

export const enquiriesRelations = relations(enquiries, ({ one }) => ({
  assigned: one(staff, { fields: [enquiries.assigned_to], references: [staff.user_id] }),
  appointment: one(appointments, { fields: [enquiries.appointment_id], references: [appointments.id] }),
}))

export const appSessionsRelations = relations(app_sessions, ({ one }) => ({
  user: one(users, { fields: [app_sessions.user_id], references: [users.id] }),
  patient: one(patients, { fields: [app_sessions.patient_id], references: [patients.id] }),
}))

export const notificationLogRelations = relations(notification_log, ({ one }) => ({
  appointment: one(appointments, { fields: [notification_log.appointment_id], references: [appointments.id] }),
  payment: one(payments, { fields: [notification_log.payment_id], references: [payments.id] }),
}))
