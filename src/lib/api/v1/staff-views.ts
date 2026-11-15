import 'server-only'
import { tx } from '@/lib/i18n-text'
import type { StaffUser } from '@/lib/auth/staff-core'
import type { Dashboard } from '@/lib/admin/dashboard'
import type { AdminApptRow } from '@/lib/booking/admin'
import type { AppointmentDetail } from '@/lib/booking/staff-ops'
import type { DayAvailability } from '@/lib/booking/slots'
import type { PatientListRow } from '@/lib/patients/admin'
import { lastAndNextVisit, type getPatientDetail } from '@/lib/patients/admin'
import type { EnquiryListRow, getEnquiryDetail } from '@/lib/enquiries/admin'
import type { PaymentDetail, PaymentListRow } from '@/lib/payments/admin'
import type { TestimonialRow } from '@/lib/feedback/moderation'
import type { NotificationRow } from '@/lib/notify/admin'
import { maskPayload } from '@/lib/notify/admin'
import { isPast } from '@/lib/payments/math'
import type {
  AppointmentDetailResponse,
  AppointmentStatus,
  AppointmentSummary,
  AvailabilityResponse,
  DashboardResponse,
  EnquiryDetailResponse,
  EnquirySummary,
  FeedbackItem,
  NotificationItem,
  PatientDetailResponse,
  PatientSummary,
  PaymentDetailResponse,
  PaymentSummary,
} from './contract/staff'

/**
 * Database rows to /api/v1/staff response shapes. Bilingual names become English; nothing here
 * decides access (the lib functions already applied the role and doctor scope).
 */
const en = (v: unknown) => tx(v as Parameters<typeof tx>[0], 'en')

export function dashboardView(d: Dashboard): DashboardResponse {
  return {
    date: d.date,
    appointments: d.appointments.map((a) => ({
      id: a.id,
      ref: a.ref,
      start_at: a.start_at,
      status: a.status,
      mode: a.mode,
      payment_mode: a.payment_mode,
      arrived_at: a.arrived_at,
      patient_name: a.patient?.name ?? 'Patient',
      service_name: en(a.service?.name),
    })),
    counts: { upcoming: d.upcoming, arrived: d.arrived, completed: d.completed, new_enquiries: d.newEnquiries, pending_feedback: d.pendingFeedback },
    money: d.money,
    alerts: d.alerts.map(({ kind, tone, text }) => ({ kind, tone, text })),
  }
}

export function appointmentSummary(a: AdminApptRow): AppointmentSummary {
  return {
    id: a.id,
    ref: a.ref,
    start_at: a.start_at,
    end_at: a.end_at,
    status: a.status as AppointmentStatus,
    mode: a.mode,
    source: a.source,
    payment_mode: a.payment_mode,
    fee_paise: a.fee_paise,
    arrived_at: a.arrived_at,
    hold_expires_at: a.hold_expires_at,
    concern: a.concern,
    patient: a.patient,
    service: a.service ? { id: a.service.id, slug: a.service.slug, name: en(a.service.name) } : null,
  }
}

export function appointmentDetailView(d: AppointmentDetail, user: Pick<StaffUser, 'role'>): AppointmentDetailResponse {
  const a = d.appt
  return {
    appointment: {
      id: a.id,
      ref: a.ref,
      start_at: a.start_at,
      end_at: a.end_at,
      status: a.status,
      mode: a.mode,
      source: a.source,
      payment_mode: a.payment_mode,
      fee_paise: a.fee_paise,
      arrived_at: a.arrived_at,
      hold_expires_at: a.hold_expires_at,
      concern: a.concern,
      patient: { id: d.patient.id, name: d.patient.name, phone: d.patient.phone },
      service: { id: d.service.id, slug: d.service.slug, name: en(d.service.name) },
      locale: a.locale,
      internal_notes: a.internal_notes,
      cancelled_at: a.cancelled_at,
      cancelled_by: a.cancelled_by,
      cancel_reason: a.cancel_reason,
      rescheduled_from: a.rescheduled_from,
      moved_to: d.movedTo,
      created_at: a.created_at,
    },
    patient: { id: d.patient.id, name: d.patient.name, phone: d.patient.phone, email: d.patient.email },
    service: { id: d.service.id, slug: d.service.slug, name: en(d.service.name), duration_min: d.service.duration_min },
    doctor: { id: d.doctor.id, name: en(d.doctor.name) },
    history: d.history.map((h) => ({ id: h.id, ref: h.ref, start_at: h.start_at, status: h.status, service_name: en(h.service?.name) })),
    payments: d.payments,
    messages: d.messages,
    money: {
      paid_paise: d.paidPaise,
      refunded_paise: d.refundedPaise,
      net_paid_paise: d.netPaidPaise,
      policy_refund_percent: d.policyRefundPercent,
      policy_refund_paise: d.policyRefundPaise,
    },
    patient_link: d.live ? d.patientLink : null,
    actions: {
      confirm: a.status === 'held' || a.status === 'expired',
      arrived: a.status === 'confirmed' && !a.arrived_at,
      completed: a.status === 'confirmed',
      no_show: a.status === 'confirmed' && d.started && !a.arrived_at,
      resend: a.status === 'confirmed',
      reschedule: d.live,
      cancel: d.live,
      set_refund_percent: d.live && user.role === 'owner' && d.netPaidPaise > 0,
    },
  }
}

export function availabilityView(service: { slug: string; name: unknown; duration_min: number }, days: DayAvailability[]): AvailabilityResponse {
  return {
    service: { slug: service.slug, name: en(service.name), duration_min: service.duration_min },
    days: days.map((d) => ({
      date: d.date,
      weekday: d.weekday,
      closed: d.closed ?? null,
      closed_note: d.closedNote ?? null,
      available_count: d.availableCount,
      slots: d.slots.map((s) => ({ start: s.start, label: s.label, available: s.available })),
    })),
  }
}

export function patientSummary(p: PatientListRow, now = Date.now()): PatientSummary {
  const { visits, last, next } = lastAndNextVisit(p.appointments ?? [], now)
  return {
    id: p.id,
    name: p.name,
    phone: p.phone,
    email: p.email,
    locale: p.locale,
    created_at: p.created_at,
    visits,
    last_visit_at: last?.start_at ?? null,
    next_visit_at: next?.start_at ?? null,
  }
}

export function patientDetailView(d: NonNullable<Awaited<ReturnType<typeof getPatientDetail>>>): PatientDetailResponse {
  const p = d.patient
  return {
    patient: { id: p.id, name: p.name, phone: p.phone, email: p.email, locale: p.locale, notes: p.notes, created_at: p.created_at },
    visits: d.visits.map(({ service, ...v }) => ({ ...v, service_name: en(service?.name) })),
    payments: d.payments,
    invoices: d.invoices,
    feedback: d.feedback,
    editable: d.editable,
  }
}

export function enquirySummary(e: EnquiryListRow): EnquirySummary {
  const { assigned, ...rest } = e
  return { ...rest, assigned_to_name: assigned?.full_name ?? null }
}

export function enquiryDetailView(d: NonNullable<Awaited<ReturnType<typeof getEnquiryDetail>>>, canEdit: boolean): EnquiryDetailResponse {
  const e = d.enquiry
  return {
    enquiry: {
      id: e.id,
      name: e.name,
      phone: e.phone,
      email: e.email,
      concern: e.concern,
      message: e.message,
      preferred_time: e.preferred_time,
      source_page: e.source_page,
      status: e.status,
      created_at: e.created_at,
      assigned_to_name: d.assignedTo,
      locale: e.locale,
      consent: e.consent,
      notes: e.notes,
      assigned_to: e.assigned_to,
      appointment_id: e.appointment_id,
    },
    patient_id: d.patientId,
    can_edit: canEdit,
  }
}

type PaymentBase = Pick<
  PaymentListRow,
  | 'id'
  | 'created_at'
  | 'paid_at'
  | 'status'
  | 'method'
  | 'provider'
  | 'amount_paise'
  | 'refunded_paise'
  | 'purpose'
  | 'razorpay_payment_link_id'
  | 'payment_link_url'
  | 'link_expires_at'
  | 'failure_reason'
  | 'receipt_sent_at'
  | 'appointment_id'
  | 'patient_id'
>

function paymentBase(p: PaymentBase, appointment: { ref: string; start_at: string; status: string } | null, patient: { name: string; phone: string } | null): PaymentSummary {
  return {
    id: p.id,
    created_at: p.created_at,
    paid_at: p.paid_at,
    status: p.status,
    method: p.method,
    provider: p.provider,
    amount_paise: p.amount_paise,
    refunded_paise: p.refunded_paise,
    purpose: p.purpose,
    is_link: Boolean(p.razorpay_payment_link_id),
    payment_link_url: p.payment_link_url,
    link_expires_at: p.link_expires_at,
    failure_reason: p.failure_reason,
    receipt_sent: Boolean(p.receipt_sent_at),
    appointment: appointment && p.appointment_id ? { id: p.appointment_id, ref: appointment.ref, start_at: appointment.start_at, status: appointment.status as AppointmentStatus } : null,
    patient: patient && p.patient_id ? { id: p.patient_id, name: patient.name, phone: patient.phone } : null,
  }
}

export function paymentSummary(p: PaymentListRow): PaymentSummary {
  return paymentBase(p, p.appointment, p.patient)
}

export function paymentDetailView(d: PaymentDetail, user: { canEdit: boolean }): PaymentDetailResponse {
  const p = d.payment
  const isLink = Boolean(p.razorpay_payment_link_id)
  const linkActive = isLink && p.status === 'created' && !isPast(p.link_expires_at)
  const paid = ['captured', 'partially_refunded', 'refunded'].includes(p.status)
  return {
    payment: { ...paymentBase(p, p.appointment, p.patient), razorpay_order_id: p.razorpay_order_id, razorpay_payment_id: p.razorpay_payment_id, attempts: p.attempts },
    refunds: d.refunds.map((r) => ({ id: r.id, amount_paise: r.amount_paise, status: r.status, reason: r.reason, created_at: r.created_at })),
    documents: d.documents,
    events: d.events,
    created_by_name: d.createdBy?.full_name ?? null,
    actions: { resend_link: user.canEdit && linkActive, cancel_link: user.canEdit && linkActive, resend_receipt: user.canEdit && paid },
  }
}

export function feedbackItem(t: TestimonialRow): FeedbackItem {
  return {
    id: t.id,
    patient_name: t.patient_name,
    display_name: t.display_name,
    city: t.city,
    rating: t.rating,
    body: t.body,
    locale: t.locale,
    youtube_id: t.youtube_id,
    brand: t.brand,
    source: t.source,
    publish_consent: t.publish_consent,
    status: t.status,
    featured: t.featured,
    is_sample: t.is_sample,
    created_at: t.created_at,
    appointment: t.appointment ?? null,
  }
}

export function notificationItem(n: NotificationRow): NotificationItem {
  return { ...n, payload: maskPayload(n.payload) }
}
