/**
 * Booking leads (src/lib/booking/lead.ts): online booking saves the patient's details first, as a
 * "booking" enquiry, so the clinic can call back when the booking is not finished.
 *  - booking a time links the appointment and copies the intake to it
 *  - the enquiry turns "booked" only once the appointment is confirmed (paid or pay later)
 *  - the front desk is alerted once per unfinished booking, after 30 minutes, but not while the
 *    patient may still be paying
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { appointments, enquiries } from '@/lib/db'
import { bookAppointment } from '@/lib/db/procedures'
import { attachLead, claimUnfinishedLeads, markLeadBooked, saveLead, unfinishedLeadText, FOLLOW_UP_AFTER_MIN } from '@/lib/booking/lead'
import { setupAppDb } from '../support/app-db'

const db = await setupAppDb()
const DOCTOR = '11111111-1111-4111-8111-111111111111'
const HAIR = '22222222-0000-4000-8000-000000000001'

let n = 0
const phone = () => `+9197100${String(++n).padStart(5, '0')}`
let slots = 0
const freshSlot = () => new Date(Date.UTC(2031, 0, 7, 4, 30) + slots++ * 6 * 60 * 60_000)
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000)

async function newLead(name = 'Lead Patient') {
  const id = await saveLead(
    { name, phone: phone(), email: 'lead@example.com', previousTreatment: 'Neem oil for a month', concern: 'Itchy red rash on both arms for two weeks.', locale: 'en', photos: [] },
    null,
  )
  return enquiry(id)
}

function book(lead: { name: string; phone: string }, payment: 'online' | 'at_clinic') {
  return bookAppointment({
    doctorId: DOCTOR,
    serviceId: HAIR,
    startAt: freshSlot(),
    mode: 'video',
    patientName: lead.name,
    phone: lead.phone,
    paymentMode: payment,
    source: 'online',
    holdMinutes: 10,
    tokenHash: null,
    locale: 'en',
  })
}

const enquiry = async (id: string) => (await db.select().from(enquiries).where(eq(enquiries.id, id)))[0]!

describe('booking leads', () => {
  it('saves the details as a new booking enquiry', async () => {
    const lead = await newLead()
    expect(lead).toMatchObject({ kind: 'booking', status: 'new', source_page: '/book', previous_treatment: 'Neem oil for a month', consent: true })
    expect(lead.message).toContain('Itchy red rash')
  })

  it('updates the open lead instead of starting another', async () => {
    const lead = await newLead()
    const id = await saveLead(
      { name: 'Renamed', phone: lead.phone, email: 'new@example.com', previousTreatment: 'None', concern: 'Itchy red rash, now on the legs too.', locale: 'hi', photos: [] },
      lead,
    )
    expect(id).toBe(lead.id)
    expect(await enquiry(id)).toMatchObject({ name: 'Renamed', email: 'new@example.com', previous_treatment: 'None', locale: 'hi' })
  })

  it('a pay-later booking books the lead straight away and carries the intake over', async () => {
    const lead = await newLead()
    const appt = await book(lead, 'at_clinic')
    expect(appt.status).toBe('confirmed')
    await attachLead(lead, appt, 'Hair & Scalp Consultation')
    expect(await enquiry(lead.id)).toMatchObject({ status: 'booked', appointment_id: appt.id, concern: 'Hair & Scalp Consultation' })
    const [row] = await db.select().from(appointments).where(eq(appointments.id, appt.id))
    expect(row!.previous_treatment).toBe('Neem oil for a month')
  })

  it('a booking held for online payment stays open until the payment confirms it', async () => {
    const lead = await newLead()
    const appt = await book(lead, 'online')
    expect(appt.status).toBe('held')
    await attachLead(lead, appt, 'Hair & Scalp Consultation')
    expect(await enquiry(lead.id)).toMatchObject({ status: 'new', appointment_id: appt.id })
    // While the patient may still be paying, no call-back alert.
    expect((await claimUnfinishedLeads(later(FOLLOW_UP_AFTER_MIN + 1))).map((l) => l.id)).not.toContain(lead.id)
    await markLeadBooked(appt.id)
    expect((await enquiry(lead.id)).status).toBe('booked')
  })

  it('alerts once for a patient who stopped, and after the payment window for one who did not pay', async () => {
    const stopped = await newLead('Stopped Patient')
    const unpaid = await newLead('Unpaid Patient')
    const appt = await book(unpaid, 'online')
    await attachLead(unpaid, appt, 'Hair & Scalp Consultation')

    // Not before half an hour has passed.
    expect((await claimUnfinishedLeads(later(FOLLOW_UP_AFTER_MIN - 5))).map((l) => l.id)).not.toContain(stopped.id)

    await db.update(appointments).set({ status: 'expired' }).where(eq(appointments.id, appt.id))
    const claimed = await claimUnfinishedLeads(later(FOLLOW_UP_AFTER_MIN + 1))
    expect(claimed.map((l) => l.id)).toEqual(expect.arrayContaining([stopped.id, unpaid.id]))
    expect((await claimUnfinishedLeads(later(FOLLOW_UP_AFTER_MIN + 60))).map((l) => l.id)).not.toContain(stopped.id)

    expect(unfinishedLeadText(claimed.find((l) => l.id === stopped.id)!)).toMatch(/Stopped Patient .* did not choose a time/)
    expect(unfinishedLeadText(claimed.find((l) => l.id === unpaid.id)!)).toMatch(/chose a time but did not pay/)
  })

  it('never alerts for leads that are booked or already contacted', async () => {
    const contacted = await newLead()
    await db.update(enquiries).set({ status: 'contacted' }).where(eq(enquiries.id, contacted.id))
    expect((await claimUnfinishedLeads(later(FOLLOW_UP_AFTER_MIN + 1))).map((l) => l.id)).not.toContain(contacted.id)
  })
})
