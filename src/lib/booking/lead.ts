import 'server-only'
import { and, eq, inArray, isNull, lte } from 'drizzle-orm'
import { cookies } from 'next/headers'
import { db, appointments, enquiries } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { audit } from '@/lib/audit'
import { env } from '@/lib/env'
import { formatPhone } from '@/lib/format'
import { hmacHex, safeEqual } from '@/lib/security/tokens'
import { saveIntakePhotos } from '@/lib/storage'

/**
 * Booking leads. Online booking starts with the patient's details (name, phone, email, previous
 * treatment, the problem, photos), saved straight away as a "booking" enquiry. If the patient
 * leaves before booking a time or paying, the clinic still has their details in Enquiries to call
 * them back. Choosing a time and paying come next, and the appointment is linked to the enquiry.
 *
 * The browser keeps the enquiry id in a signed httpOnly cookie, so personal details never go in a
 * URL. A lead turns "booked" once its appointment is confirmed (pay later, or payment received).
 */
const COOKIE = 'kd_lead'
const MAX_AGE_DAYS = 14
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type BookingLead = typeof enquiries.$inferSelect

const sign = (id: string) => hmacHex(env.tokenSecret, `lead~${id}`).slice(0, 32)

export async function setLeadCookie(id: string): Promise<void> {
  ;(await cookies()).set(COOKIE, `${id}.${sign(id)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * MAX_AGE_DAYS,
  })
}

/** The booking lead this browser started, if any (booked or not). */
export async function leadFromCookie(): Promise<BookingLead | null> {
  const raw = (await cookies()).get(COOKIE)?.value
  if (!raw) return null
  const [id, sig] = raw.split('.')
  if (!id || !sig || !UUID.test(id) || !safeEqual(sig, sign(id))) return null
  const lead = db.select().from(enquiries).where(eq(enquiries.id, id)).get()
  return lead && lead.kind === 'booking' ? lead : null
}

/** A lead is still open while it is not booked or closed: its details carry on to the next steps. */
export const isOpenLead = (lead: BookingLead | null): lead is BookingLead => !!lead && (lead.status === 'new' || lead.status === 'contacted')

export type LeadInput = {
  name: string
  phone: string // E.164
  email: string | null
  previousTreatment: string
  concern: string
  locale: 'en' | 'hi'
  photos: File[]
}

/**
 * Save the details: update the open lead (photos are replaced only when new ones are attached),
 * or start a new one. Photos that fail to save are logged and skipped; the details never are.
 */
export async function saveLead(input: LeadInput, open: BookingLead | null): Promise<string> {
  const fields = {
    name: input.name,
    phone: input.phone,
    email: input.email,
    message: input.concern,
    previous_treatment: input.previousTreatment,
    locale: input.locale,
    consent: true,
  }
  let id: string
  if (open) {
    db.update(enquiries).set(fields).where(eq(enquiries.id, open.id)).run()
    id = open.id
  } else {
    id = db
      .insert(enquiries)
      .values({ ...fields, kind: 'booking', source_page: '/book' })
      .returning({ id: enquiries.id })
      .get().id
  }
  if (input.photos.length) {
    try {
      const paths = await saveIntakePhotos(id, input.photos)
      db.update(enquiries).set({ intake_photos: paths }).where(eq(enquiries.id, id)).run()
    } catch (err) {
      console.error('[booking] lead photos not saved', err instanceof Error ? err.message : err)
    }
  }
  return id
}

/**
 * Link the lead to the appointment just booked and copy its intake there. A confirmed appointment
 * (pay later or free) books the lead now; one held for payment does so when payment arrives.
 */
export function attachLead(lead: BookingLead, appt: { id: string; status: string }, serviceName: string): void {
  try {
    db.update(appointments)
      .set({ previous_treatment: lead.previous_treatment, intake_photos: lead.intake_photos })
      .where(eq(appointments.id, appt.id))
      .run()
    db.update(enquiries)
      .set({ appointment_id: appt.id, concern: serviceName, ...(appt.status === 'confirmed' ? { status: 'booked' as const } : {}) })
      .where(eq(enquiries.id, lead.id))
      .run()
  } catch (err) {
    console.error('[booking] lead not linked', err instanceof Error ? err.message : err)
  }
}

/** The appointment is confirmed (payment received, or switched to pay later): its lead is booked. */
export function markLeadBooked(appointmentId: string): void {
  try {
    const rows = db
      .update(enquiries)
      .set({ status: 'booked' })
      .where(and(eq(enquiries.appointment_id, appointmentId), eq(enquiries.kind, 'booking'), inArray(enquiries.status, ['new', 'contacted'])))
      .returning({ id: enquiries.id })
      .all()
    for (const r of rows) void audit(null, 'enquiry.booked', 'enquiry', r.id, { after: { status: 'booked', appointment_id: appointmentId } })
  } catch (err) {
    console.error('[booking] lead not marked booked', err instanceof Error ? err.message : err)
  }
}

/** How long after the details were given an unfinished booking is flagged to staff. */
export const FOLLOW_UP_AFTER_MIN = 30

/**
 * Booking leads left unfinished for `FOLLOW_UP_AFTER_MIN` minutes, each claimed once so staff are
 * alerted once. A lead whose appointment is still held (the patient may be paying) waits.
 */
export function claimUnfinishedLeads(now: Date = new Date()): BookingLead[] {
  const cutoff = iso(now.getTime() - FOLLOW_UP_AFTER_MIN * 60_000)
  const due = db
    .select()
    .from(enquiries)
    .where(and(eq(enquiries.kind, 'booking'), eq(enquiries.status, 'new'), isNull(enquiries.followup_alerted_at), lte(enquiries.updated_at, cutoff)))
    .limit(50)
    .all()
  const claimed: BookingLead[] = []
  for (const lead of due) {
    if (lead.appointment_id) {
      const appt = db.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, lead.appointment_id)).get()
      if (appt?.status === 'held') continue
    }
    const won = db
      .update(enquiries)
      .set({ followup_alerted_at: iso(now) })
      .where(and(eq(enquiries.id, lead.id), isNull(enquiries.followup_alerted_at)))
      .returning({ id: enquiries.id })
      .get()
    if (won) claimed.push(lead)
  }
  return claimed
}

/** One-line staff alert for an unfinished booking. */
export function unfinishedLeadText(lead: Pick<BookingLead, 'name' | 'phone' | 'appointment_id' | 'message'>): string {
  const step = lead.appointment_id ? 'chose a time but did not pay' : 'did not choose a time'
  const concern = lead.message ? ` · "${lead.message.slice(0, 160)}${lead.message.length > 160 ? '…' : ''}"` : ''
  return `Unfinished online booking: ${lead.name} (${formatPhone(lead.phone)}) gave their details but ${step}. Please call back.${concern}`
}
