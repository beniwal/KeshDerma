import { describe, expect, it } from 'vitest'
import {
  appointmentIcs,
  bookingEmail,
  refundNote,
  staffText,
  whatsapp,
  whenText,
  type BookingMessageInput,
} from '@/lib/notify/templates/booking'

const input = (over: Partial<BookingMessageInput> = {}): BookingMessageInput => ({
  locale: 'en',
  patientName: 'Asha Verma',
  serviceName: 'Hair & Scalp Consultation',
  doctorName: 'Dr. Devendra',
  startAt: '2026-11-09T04:30:00.000Z', // Monday 10:00 IST
  endAt: '2026-11-09T04:50:00.000Z',
  mode: 'in_clinic',
  ref: 'AB12CD34',
  paymentMode: 'at_clinic',
  feePaise: 50000,
  paidPaise: 0,
  manageUrl: 'https://keshderma.test/en/appointment/tok123',
  manageToken: 'tok123',
  icsUid: 'uid1@keshderma.test',
  clinic: { name: 'KeshDerma Clinic', phone: '+919000000000', whatsapp: '+919000000000', email: 'care@keshderma.test', address: 'Line 1, Jaipur, Rajasthan 302001', mapUrl: 'https://maps.example' },
  siteUrl: 'https://keshderma.test',
  ...over,
})

describe('WhatsApp parameter builders', () => {
  it('formats the date and time in IST for the message locale', () => {
    expect(whenText('2026-11-09T04:30:00.000Z', 'en')).toBe('Monday, 9 November, 10:00 am')
    expect(whenText('2026-11-09T04:30:00.000Z', 'hi')).toMatch(/^सोमवार, 9 नवंबर, /)
  })

  it('booking_confirmed and booking_received: name, service, when, ref + manage button', () => {
    for (const msg of [whatsapp.bookingConfirmed(input()), whatsapp.bookingReceived(input())]) {
      expect(msg.params).toEqual(['Asha', 'Hair & Scalp Consultation', 'Monday, 9 November, 10:00 am', 'AB12CD34'])
      expect(msg.buttonUrlSuffix).toBe('tok123')
    }
    expect(whatsapp.bookingConfirmed(input()).template).toBe('booking_confirmed')
    expect(whatsapp.bookingReceived(input()).template).toBe('booking_received')
  })

  it('reminders carry the address (or video note) and the manage button', () => {
    expect(whatsapp.reminder24h(input()).params).toEqual(['Asha', 'Monday, 9 November, 10:00 am', 'Line 1, Jaipur, Rajasthan 302001'])
    expect(whatsapp.reminder24h(input({ mode: 'video' })).params[2]).toMatch(/Video consultation/)
    const short = whatsapp.reminder2h(input())
    expect(short).toMatchObject({ template: 'reminder_2h', params: ['Asha', '10:00 am'], buttonUrlSuffix: 'tok123' })
  })

  it('rescheduled: name, new when, ref', () => {
    expect(whatsapp.rescheduled(input()).params).toEqual(['Asha', 'Monday, 9 November, 10:00 am', 'AB12CD34'])
  })

  it('cancelled carries a refund note and no button', () => {
    const msg = whatsapp.cancelled(input({ paymentMode: 'online', paidPaise: 50000 }), { paidPaise: 50000, refundedPaise: 25000 })
    expect(msg.params[2]).toContain('₹250')
    expect(msg.buttonUrlSuffix).toBeUndefined()
  })

  it('feedback_request uses the ref as URL suffix', () => {
    expect(whatsapp.feedbackRequest(input())).toMatchObject({ template: 'feedback_request', params: ['Asha'], buttonUrlSuffix: 'AB12CD34' })
  })

  it('staff_alert is one line, English', () => {
    const msg = whatsapp.staffAlert('New booking\nline two')
    expect(msg).toMatchObject({ template: 'staff_alert', params: ['New booking line two'], locale: 'en' })
    expect(staffText.newBooking({ ref: 'R1', patientName: 'A', patientPhone: '+91', serviceName: 'S', startAt: input().startAt, paymentMode: 'at_clinic', feePaise: 50000 })).toContain('pay later ₹500')
  })

  it('uses the appointment locale (Hindi)', () => {
    const msg = whatsapp.bookingConfirmed(input({ locale: 'hi', serviceName: 'बाल व स्कैल्प परामर्श' }))
    expect(msg.locale).toBe('hi')
    expect(msg.params[1]).toBe('बाल व स्कैल्प परामर्श')
  })
})

describe('refund notes', () => {
  it('covers each outcome in both languages', () => {
    expect(refundNote('en', { paidPaise: 0, refundedPaise: 0 })).toMatch(/No payment was taken/)
    expect(refundNote('en', { paidPaise: 50000, refundedPaise: 50000 })).toMatch(/₹500/)
    expect(refundNote('en', { paidPaise: 50000, refundedPaise: 0 })).toMatch(/not eligible/)
    expect(refundNote('en', { paidPaise: 50000, refundedPaise: 0, refundFailed: true })).toMatch(/Our team/)
    expect(refundNote('hi', { paidPaise: 50000, refundedPaise: 50000 })).toMatch(/रिफ़ंड/)
  })
})

describe('emails', () => {
  it('confirmation email has details, manage CTA and an .ics invite', () => {
    const e = bookingEmail('confirmed', input({ paymentMode: 'online', paidPaise: 50000 }))
    expect(e.subject).toBe('Confirmed: Hair & Scalp Consultation on 9 Nov')
    expect(e.html).toContain('https://keshderma.test/en/appointment/tok123')
    expect(e.text).toContain('Paid online · ₹500')
    expect(e.text).toContain('AB12CD34')
    expect(e.attachments?.[0]).toMatchObject({ filename: 'keshderma-AB12CD34.ics' })
    expect(String(e.attachments?.[0].content)).toContain('METHOD:PUBLISH')
  })

  it('pay-later email shows the amount due', () => {
    expect(bookingEmail('received', input()).text).toContain('Payment due before consultation · ₹500')
  })

  it('cancellation email attaches a CANCEL invite and offers rebooking', () => {
    const e = bookingEmail('cancelled', input(), { refund: { paidPaise: 0, refundedPaise: 0 }, bookUrl: 'https://keshderma.test/en/book' })
    expect(e.attachments?.[0].filename).toContain('cancelled')
    expect(String(e.attachments?.[0].content)).toContain('METHOD:CANCEL')
    expect(e.text).toContain('https://keshderma.test/en/book')
    expect(e.text).toContain('No payment was taken')
  })

  it('Hindi email is in Hindi', () => {
    const e = bookingEmail('reminder24', input({ locale: 'hi' }))
    expect(e.subject).toMatch(/^रिमाइंडर/)
    expect(e.html).toContain('नमस्ते Asha')
    expect(e.attachments).toBeUndefined()
  })

  it('escapes patient-supplied text in HTML', () => {
    const e = bookingEmail('confirmed', input({ patientName: '<script>x</script>' }))
    expect(e.html).not.toContain('<script>x')
  })
})

describe('appointment ICS', () => {
  it('uses the stable UID and the clinic as organizer', () => {
    const ics = appointmentIcs(input(), { sequence: 7, stamp: new Date('2026-11-07T00:00:00Z') })
    expect(ics).toContain('UID:uid1@keshderma.test')
    expect(ics).toContain('SEQUENCE:7')
    expect(ics).toContain('ORGANIZER;CN=KeshDerma Clinic:mailto:care@keshderma.test')
  })
})
