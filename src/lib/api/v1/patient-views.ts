import 'server-only'
import { env } from '@/lib/env'
import { tx } from '@/lib/i18n-text'
import type { ClinicSettings, BookingSettings } from '@/lib/settings-schema'
import type { ServiceRow } from '@/lib/booking/data'
import type { AppointmentContext } from '@/lib/booking/notices'
import type { listPatientAppointments } from '@/lib/booking/patient'
import { allowedPaymentModes, canPatientCancel, canPatientReschedule, isHoldExpired, refundPercentFor } from '@/lib/booking/policy'
import { signedManageToken } from '@/lib/booking/tokens'
import type { AppointmentDocument } from '@/lib/invoices'
import type { AppointmentStatus } from './contract/staff'
import type { ClinicInfo, Locale, PatientAppointmentDetail, PatientAppointmentSummary, PublicService } from './contract/patient'

/** Rows to the patient app's response shapes, in the patient's language. */
const t = (v: unknown, locale: Locale) => tx(v as Parameters<typeof tx>[0], locale)

export function clinicInfoView(c: ClinicSettings, locale: Locale): ClinicInfo {
  const a = c.address
  return {
    name: c.name,
    doctor_name: t(c.doctorName, locale),
    phone: c.phone,
    whatsapp: c.whatsapp,
    email: c.email,
    address: c.onlineOnly
      ? locale === 'hi'
        ? 'ऑनलाइन वीडियो परामर्श'
        : 'Online video consultations'
      : [a.line1, a.line2, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', '),
    // Older app versions always show a Directions button: send them to the contact page, which
    // lists the partner centre and the medicine store.
    map_url: c.onlineOnly ? `${env.siteUrl}/${locale}/contact` : c.mapUrl,
    online_only: c.onlineOnly,
    hours: c.hours.map((h) => ({ days: t(h.days, locale), open: h.open, close: h.close })),
  }
}

export function publicServiceView(s: ServiceRow, locale: Locale): PublicService {
  return {
    slug: s.slug,
    name: t(s.name, locale),
    description: s.description ? t(s.description, locale) : null,
    duration_min: s.duration_min,
    fee_paise: s.fee_paise,
    modes: s.modes,
    payment_modes: Object.fromEntries(s.modes.map((m) => [m, allowedPaymentModes(s, m)])),
  }
}

/** The website page where a held booking is paid (Razorpay checkout, UPI included). */
export function payUrl(locale: Locale, ref: string): string {
  return `${env.siteUrl}/${locale}/pay/${ref}`
}

type SummaryRow = Awaited<ReturnType<typeof listPatientAppointments>>[number]

export function patientAppointmentSummary(a: SummaryRow, locale: Locale): PatientAppointmentSummary {
  return {
    id: a.id,
    ref: a.ref,
    start_at: a.start_at,
    end_at: a.end_at,
    status: a.status as AppointmentStatus,
    mode: a.mode,
    payment_mode: a.payment_mode,
    fee_paise: a.fee_paise,
    hold_expires_at: a.hold_expires_at,
    service_name: t(a.service_name, locale),
    doctor_name: t(a.doctor_name, locale),
  }
}

export function patientAppointmentDetail(
  ctx: AppointmentContext,
  extra: { settings: BookingSettings; paidPaise: number; refundedPaise: number; documents: AppointmentDocument[]; locale: Locale; now?: Date },
): PatientAppointmentDetail {
  const a = ctx.appt
  const now = extra.now ?? new Date()
  const locale = extra.locale
  const holdOpen = a.status === 'held' && !isHoldExpired(a, now)
  const live = a.status === 'confirmed' || holdOpen
  return {
    appointment: {
      id: a.id,
      ref: a.ref,
      start_at: a.start_at,
      end_at: a.end_at,
      status: a.status,
      mode: a.mode,
      payment_mode: a.payment_mode,
      fee_paise: a.fee_paise,
      hold_expires_at: a.hold_expires_at,
      service_name: t(ctx.service.name, locale),
      doctor_name: t(ctx.doctor.name, locale),
      concern: a.concern,
      cancelled_at: a.cancelled_at,
      cancel_reason: a.cancel_reason,
    },
    money: { paid_paise: extra.paidPaise, refunded_paise: extra.refundedPaise },
    documents: extra.documents.map((d) => ({ id: d.id, number: d.number, kind: d.kind, total_paise: d.totalPaise, issued_at: d.issuedAt, url: d.downloadUrl })),
    actions: {
      pay: holdOpen && a.payment_mode === 'online' && a.fee_paise > 0,
      pay_at_clinic: holdOpen && allowedPaymentModes(ctx.service, a.mode).includes('at_clinic'),
      cancel: canPatientCancel(a, now, extra.settings),
      reschedule: canPatientReschedule(a, now, extra.settings),
    },
    policy: {
      cancel_cutoff_hours: extra.settings.cancelCutoffHours,
      reschedule_cutoff_hours: extra.settings.rescheduleCutoffHours,
      refund_percent_now: refundPercentFor(a.start_at, now, extra.settings),
    },
    pay_url: holdOpen && a.payment_mode === 'online' ? payUrl(locale, a.ref) : null,
    calendar_url: live ? `${env.siteUrl}/${locale}/appointment/${signedManageToken(a.id, a.start_at)}/ics` : null,
  }
}
