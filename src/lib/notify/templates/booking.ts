/**
 * Booking message builders: WhatsApp template parameters, branded emails and the .ics invite.
 * Pure (no I/O): callers load the appointment and pass plain values, which keeps these
 * unit-testable and guarantees every message uses the appointment's own locale.
 *
 * WhatsApp template texts (en + hi) and variable positions are documented in
 * docs/whatsapp-templates.md and must match the builders below.
 */
import enBooking from '@/messages/en/booking.json'
import hiBooking from '@/messages/hi/booking.json'
import { format } from '@/i18n/translate'
import { formatDate, formatINR } from '@/lib/format'
import { emailLayout } from '@/lib/notify/email'
import type { EmailAttachment } from '@/lib/notify/email'
import type { WhatsAppTemplateName } from '@/lib/notify/whatsapp'
import { buildIcs, googleCalendarTemplateUrl } from '@/lib/calendar/ics'

export type MsgLocale = 'en' | 'hi'

const dict = { en: enBooking, hi: hiBooking }

export type ClinicContact = {
  name: string
  phone: string
  whatsapp: string
  email: string
  /** One-line postal address. */
  address: string
  mapUrl: string
}

export type BookingMessageInput = {
  locale: MsgLocale
  patientName: string
  /** Already localized. */
  serviceName: string
  doctorName: string
  startAt: string
  endAt: string
  mode: 'in_clinic' | 'video'
  ref: string
  paymentMode: 'online' | 'at_clinic'
  feePaise: number
  /** Amount captured online (0 when nothing paid yet). */
  paidPaise: number
  /** Absolute manage link, or null when none can be shown. */
  manageUrl: string | null
  /** Token used as the WhatsApp URL-button suffix ({site}/{locale}/appointment/{{1}}). */
  manageToken: string | null
  /** Stable calendar UID across reschedules. */
  icsUid: string
  clinic: ClinicContact
  siteUrl: string
}

export type WhatsAppMessage = {
  template: WhatsAppTemplateName
  params: string[]
  buttonUrlSuffix?: string
  locale: MsgLocale
}

// ----------------------------------------------------------------------------- shared text

/** "Monday, 9 November, 10:00 am" in the message locale (IST). */
export function whenText(startAt: string, locale: MsgLocale): string {
  return format(dict[locale].notify.dateTime, {
    date: formatDate(startAt, 'weekdayDate', locale),
    time: formatDate(startAt, 'time', locale),
  })
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name.trim()

function locationText(i: BookingMessageInput): string {
  return i.mode === 'video' ? dict[i.locale].calendar.eventVideo : i.clinic.address
}

function paymentText(i: BookingMessageInput): string {
  const e = dict[i.locale].notify.email
  if (i.feePaise <= 0) return e.free
  if (i.paidPaise > 0) return format(e.paid, { amount: formatINR(i.paidPaise, i.locale) })
  return format(e.due, { amount: formatINR(i.feePaise, i.locale) })
}

export type RefundOutcome = {
  /** What was taken for the booking. */
  paidPaise: number
  refundedPaise: number
  /** True when a refund was due but could not be started automatically. */
  refundFailed?: boolean
}

/** Sentence for the cancellation message about money. */
export function refundNote(locale: MsgLocale, r: RefundOutcome): string {
  const t = dict[locale].notify.refund
  if (r.refundFailed) return t.pending
  if (r.paidPaise <= 0) return t.nothingPaid
  if (r.refundedPaise > 0) return format(t.amount, { amount: formatINR(r.refundedPaise, locale) })
  return t.none
}

// ----------------------------------------------------------------------------- WhatsApp

const button = (i: BookingMessageInput) => (i.manageToken ? { buttonUrlSuffix: i.manageToken } : {})

export const whatsapp = {
  /** {{1}} name, {{2}} service, {{3}} date & time, {{4}} ref; URL button: manage token. */
  bookingConfirmed(i: BookingMessageInput): WhatsAppMessage {
    return { template: 'booking_confirmed', params: [firstName(i.patientName), i.serviceName, whenText(i.startAt, i.locale), i.ref], ...button(i), locale: i.locale }
  },
  /** Booked to pay later (a payment link follows). Same variables and button as booking_confirmed. */
  bookingReceived(i: BookingMessageInput): WhatsAppMessage {
    return { template: 'booking_received', params: [firstName(i.patientName), i.serviceName, whenText(i.startAt, i.locale), i.ref], ...button(i), locale: i.locale }
  },
  /** {{1}} name, {{2}} date & time, {{3}} clinic address (or video note); URL button: manage token. */
  reminder24h(i: BookingMessageInput): WhatsAppMessage {
    return { template: 'reminder_24h', params: [firstName(i.patientName), whenText(i.startAt, i.locale), locationText(i)], ...button(i), locale: i.locale }
  },
  /** {{1}} name, {{2}} time; URL button: manage token. */
  reminder2h(i: BookingMessageInput): WhatsAppMessage {
    return { template: 'reminder_2h', params: [firstName(i.patientName), formatDate(i.startAt, 'time', i.locale)], ...button(i), locale: i.locale }
  },
  /** {{1}} name, {{2}} new date & time, {{3}} ref; URL button: manage token. */
  rescheduled(i: BookingMessageInput): WhatsAppMessage {
    return { template: 'rescheduled', params: [firstName(i.patientName), whenText(i.startAt, i.locale), i.ref], ...button(i), locale: i.locale }
  },
  /** {{1}} name, {{2}} date & time, {{3}} refund note. No button. */
  cancelled(i: BookingMessageInput, refund: RefundOutcome): WhatsAppMessage {
    return { template: 'cancelled', params: [firstName(i.patientName), whenText(i.startAt, i.locale), refundNote(i.locale, refund)], locale: i.locale }
  },
  /** {{1}} name; URL button suffix: appointment ref ({site}/{locale}/feedback?a={{1}}). */
  feedbackRequest(i: Pick<BookingMessageInput, 'patientName' | 'ref' | 'locale'>): WhatsAppMessage {
    return { template: 'feedback_request', params: [firstName(i.patientName)], buttonUrlSuffix: i.ref, locale: i.locale }
  },
  /** {{1}} alert text. Always English (front desk). */
  staffAlert(text: string): WhatsAppMessage {
    return { template: 'staff_alert', params: [text.replace(/\s+/g, ' ').trim().slice(0, 900)], locale: 'en' }
  },
}

// ----------------------------------------------------------------------------- staff alert text (English)

export type StaffAlertInput = {
  ref: string
  patientName: string
  patientPhone: string
  serviceName: string
  startAt: string
  source?: string
  paymentMode?: 'online' | 'at_clinic'
  feePaise?: number
}

const staffWhen = (startAt: string) => `${formatDate(startAt, 'dayMonth', 'en')} ${formatDate(startAt, 'time', 'en')}`

export const staffText = {
  newBooking(a: StaffAlertInput & { paid?: boolean }): string {
    const pay = !a.feePaise ? 'no fee' : a.paid ? `paid ${formatINR(a.feePaise)}` : a.paymentMode === 'online' ? `online ${formatINR(a.feePaise)} pending` : `pay later ${formatINR(a.feePaise)}`
    return `New ${a.source ?? 'online'} booking ${a.ref}: ${a.patientName} (${a.patientPhone}) · ${a.serviceName} · ${staffWhen(a.startAt)} · ${pay}`
  },
  cancelled(a: StaffAlertInput & { by: string }): string {
    return `Cancelled ${a.ref} by ${a.by}: ${a.patientName} (${a.patientPhone}) · ${a.serviceName} · ${staffWhen(a.startAt)}`
  },
  rescheduled(a: StaffAlertInput & { oldRef: string; oldStartAt: string }): string {
    return `Rescheduled ${a.oldRef} → ${a.ref}: ${a.patientName} · ${a.serviceName} · ${staffWhen(a.oldStartAt)} → ${staffWhen(a.startAt)}`
  },
  conflict(a: StaffAlertInput): string {
    return `Payment for ${a.ref} arrived after its hold expired and the slot was taken. Refund needed: ${a.patientName} (${a.patientPhone}) · ${a.serviceName} · ${staffWhen(a.startAt)}`
  },
}

// ----------------------------------------------------------------------------- calendar

export function eventSummary(i: Pick<BookingMessageInput, 'locale' | 'serviceName'>): string {
  return format(dict[i.locale].calendar.eventTitle, { service: i.serviceName })
}

function eventDescription(i: BookingMessageInput): string {
  const t = dict[i.locale]
  return [
    `${t.summary.ref}: ${i.ref}`,
    `${t.summary.doctor}: ${i.doctorName}`,
    i.mode === 'video' ? t.calendar.eventVideo : `${t.summary.location}: ${i.clinic.address}`,
    i.manageUrl ? format(t.calendar.eventManage, { url: i.manageUrl }) : null,
    `${i.clinic.name} · ${i.clinic.phone}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** RFC 5545 invite for the appointment. `cancel` produces a METHOD:CANCEL update for the same UID. */
export function appointmentIcs(i: BookingMessageInput, opts: { cancel?: boolean; sequence?: number; stamp?: Date } = {}): string {
  return buildIcs({
    uid: i.icsUid,
    start: i.startAt,
    end: i.endAt,
    summary: eventSummary(i),
    description: eventDescription(i),
    location: i.mode === 'video' ? dict[i.locale].modes.video : i.clinic.address,
    url: i.manageUrl ?? undefined,
    organizer: { name: i.clinic.name, email: i.clinic.email },
    method: opts.cancel ? 'CANCEL' : 'PUBLISH',
    sequence: opts.sequence ?? icsSequence(),
    alarmsMinutesBefore: [120],
    stamp: opts.stamp,
  })
}

/** Monotonic SEQUENCE (seconds since 2026-01-01) so a later invite always replaces an earlier one. */
export function icsSequence(at: Date = new Date()): number {
  return Math.max(0, Math.floor((at.getTime() - Date.UTC(2026, 0, 1)) / 1000))
}

export function googleCalendarLink(i: BookingMessageInput): string {
  return googleCalendarTemplateUrl({
    start: i.startAt,
    end: i.endAt,
    summary: eventSummary(i),
    description: eventDescription(i),
    location: i.mode === 'video' ? dict[i.locale].modes.video : i.clinic.address,
  })
}

// ----------------------------------------------------------------------------- email

export type BookingEmailKind = 'confirmed' | 'received' | 'rescheduled' | 'cancelled' | 'reminder24' | 'reminder2' | 'feedback'

export type EmailMessage = { subject: string; html: string; text: string; attachments?: EmailAttachment[] }

export function bookingEmail(
  kind: BookingEmailKind,
  i: BookingMessageInput,
  extra: { refund?: RefundOutcome; feedbackUrl?: string; bookUrl?: string } = {},
): EmailMessage {
  const t = dict[i.locale]
  const e = t.notify.email
  const copy = e[kind]
  const vars = {
    name: firstName(i.patientName),
    service: i.serviceName,
    date: formatDate(i.startAt, 'dayMonth', i.locale),
    time: formatDate(i.startAt, 'time', i.locale),
    refund: extra.refund ? refundNote(i.locale, extra.refund) : '',
  }
  const rows: [string, string][] =
    kind === 'feedback'
      ? []
      : [
          [e.rows.service, i.serviceName],
          [e.rows.when, whenText(i.startAt, i.locale)],
          [e.rows.mode, t.modes[i.mode]],
          [e.rows.doctor, i.doctorName],
          ...(i.mode === 'in_clinic' ? ([[e.rows.location, i.clinic.address]] as [string, string][]) : []),
          [e.rows.payment, paymentText(i)],
          [e.rows.ref, i.ref],
        ]

  let cta: { label: string; url: string } | undefined
  if (kind === 'feedback' && extra.feedbackUrl) cta = { label: e.feedback.cta, url: extra.feedbackUrl }
  else if (kind === 'cancelled' && extra.bookUrl) cta = { label: e.cancelled.cta, url: extra.bookUrl }
  else if (kind !== 'cancelled' && i.manageUrl) cta = { label: e.manageCta, url: i.manageUrl }

  const { html, text } = emailLayout({
    preheader: format(copy.subject, vars),
    heading: copy.heading,
    intro: format(copy.intro, vars).trim(),
    rows,
    cta,
    footer: format(e.footer, { address: i.clinic.address || e.online, phone: i.clinic.phone }),
    siteUrl: i.siteUrl,
  })

  const attachments: EmailAttachment[] = []
  if (kind === 'confirmed' || kind === 'received' || kind === 'rescheduled') {
    attachments.push({ filename: `keshderma-${i.ref}.ics`, content: appointmentIcs(i), contentType: 'text/calendar; charset=utf-8; method=PUBLISH' })
  } else if (kind === 'cancelled') {
    attachments.push({ filename: `keshderma-${i.ref}-cancelled.ics`, content: appointmentIcs(i, { cancel: true }), contentType: 'text/calendar; charset=utf-8; method=CANCEL' })
  }
  return { subject: format(copy.subject, vars), html, text, ...(attachments.length ? { attachments } : {}) }
}

/** Front-desk email alert (English). */
export function staffAlertEmail(text: string, adminUrl: string, clinic: ClinicContact, siteUrl: string): EmailMessage {
  const { html, text: body } = emailLayout({
    preheader: text,
    heading: 'Front desk alert',
    intro: text,
    cta: { label: 'Open in admin', url: adminUrl },
    footer: `${clinic.name} · automated booking alert`,
    siteUrl,
  })
  return { subject: `[KeshDerma] ${text.slice(0, 120)}`, html, text: body }
}
