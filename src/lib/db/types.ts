/**
 * Row types by table name, inferred from ./schema.ts:
 *   Row<'appointments'>      a row as read
 *   NewRow<'appointments'>   what an insert accepts (defaults optional)
 *   Enums['appointment_status']
 */
import type * as schema from './schema'

type Tables = {
  users: typeof schema.users
  auth_tokens: typeof schema.auth_tokens
  doctors: typeof schema.doctors
  staff: typeof schema.staff
  services: typeof schema.services
  availability_rules: typeof schema.availability_rules
  time_off: typeof schema.time_off
  patients: typeof schema.patients
  appointments: typeof schema.appointments
  payments: typeof schema.payments
  payment_events: typeof schema.payment_events
  refunds: typeof schema.refunds
  document_counters: typeof schema.document_counters
  invoices: typeof schema.invoices
  content_pages: typeof schema.content_pages
  blog_categories: typeof schema.blog_categories
  blog_posts: typeof schema.blog_posts
  blog_post_categories: typeof schema.blog_post_categories
  media: typeof schema.media
  testimonials: typeof schema.testimonials
  google_review_snapshots: typeof schema.google_review_snapshots
  results_cases: typeof schema.results_cases
  enquiries: typeof schema.enquiries
  notification_log: typeof schema.notification_log
  settings: typeof schema.settings
  audit_log: typeof schema.audit_log
  rate_limits: typeof schema.rate_limits
}

export type TableName = keyof Tables
export type Row<T extends TableName> = Tables[T]['$inferSelect']
export type NewRow<T extends TableName> = Tables[T]['$inferInsert']

export type Enums = {
  staff_role: (typeof schema.STAFF_ROLES)[number]
  brand_line: (typeof schema.BRAND_LINES)[number]
  consult_mode: (typeof schema.CONSULT_MODES)[number]
  appointment_status: (typeof schema.APPOINTMENT_STATUSES)[number]
  appointment_source: (typeof schema.APPOINTMENT_SOURCES)[number]
  payment_mode: (typeof schema.PAYMENT_MODES)[number]
  payment_status: (typeof schema.PAYMENT_STATUSES)[number]
  page_type: (typeof schema.PAGE_TYPES)[number]
  content_status: (typeof schema.CONTENT_STATUSES)[number]
  enquiry_status: (typeof schema.ENQUIRY_STATUSES)[number]
  notification_channel: (typeof schema.NOTIFICATION_CHANNELS)[number]
  notification_status: (typeof schema.NOTIFICATION_STATUSES)[number]
}

export type { Json, I18n } from './schema'
