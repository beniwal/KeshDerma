import { test, expect as baseExpect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { placeholders, signIn, sql } from '../support/auth'
import { insertBooking } from '../support/booking'

/**
 * Appointment booking end to end against the dev server and local database:
 *  1. a patient gives their details first (saved at once as a booking enquiry), then books a
 *     pay-later video consultation and lands on the confirmation
 *  2. the patient reschedules, then cancels, from the private manage link
 *  3. a patient who stops after the details step is flagged to the front desk to call back
 *  4. reception books a walk-in, and that time is no longer offered online
 * WhatsApp/email run in "skipped" mode locally; their notification_log rows are asserted.
 * Every patient/appointment created here is removed in afterAll.
 */

const phones: string[] = []
function testPhone(): { local: string; e164: string } {
  const digits = `97${String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8)}`
  phones.push(`+91${digits}`)
  return { local: digits, e164: `+91${digits}` }
}

// Consultations are online only: every service is booked as a video consultation.
const BOOK = '/en/book?service=hair-consultation&mode=video'
const CRON_SECRET = process.env.CRON_SECRET ?? 'local-dev-cron-secret'

// The shared dev server compiles on demand and other suites run alongside: be patient.
const expect = baseExpect.configure({ timeout: 30_000 })
test.describe.configure({ mode: 'serial', timeout: 240_000 })
test.use({ navigationTimeout: 60_000, actionTimeout: 30_000 })

test.beforeAll(async () => {
  // Booking forms and staff sign-in are rate limited; clear the local counters so repeated runs stay green.
  await sql("delete from rate_limits where `key` like 'booking:%' or `key` like 'manage-%' or `key` like 'admin-login:%'")
})

test.afterAll(async () => {
  if (!phones.length) return
  // Booking enquiries (step 1) keep their photos under data/private/intake/<enquiry id>/.
  for (const { id } of await sql<{ id: string }>(`select id from enquiries where phone in (${placeholders(phones)})`, phones)) {
    fs.rmSync(path.join(process.env.DATA_DIR ?? 'data', 'private', 'intake', id), { recursive: true, force: true })
  }
  await sql(`delete from enquiries where phone in (${placeholders(phones)})`, phones)
  // The ids are read first: MySQL can't update or delete appointments filtered by a subquery on appointments.
  const ids = (
    await sql<{ id: string }>(`select a.id from appointments a join patients p on p.id = a.patient_id where p.phone in (${placeholders(phones)})`, phones)
  ).map((r) => r.id)
  // Intake photos are saved privately under data/private/intake/<appointment id>/.
  for (const id of ids) {
    fs.rmSync(path.join(process.env.DATA_DIR ?? 'data', 'private', 'intake', id), { recursive: true, force: true })
  }
  const inIds = `(${placeholders(ids)})`
  await sql(`delete from notification_log where appointment_id in ${inIds}`, ids)
  await sql(`delete from payments where appointment_id in ${inIds}`, ids)
  await sql(`update appointments set rescheduled_from = null where id in ${inIds}`, ids)
  await sql(`delete from appointments where id in ${inIds}`, ids)
  await sql(`delete from patients where phone in (${placeholders(phones)})`, phones)
})

// A 1×1 PNG: the form turns it into a JPEG in the browser, the server re-encodes it to WebP.
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** Step 1, the patient's details (email, previous treatment and the concern), then on to choosing a time. */
async function giveDetails(page: Page, name: string, phoneLocal: string, opts: { photo?: boolean; email?: boolean } = {}) {
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
  await page.fill('#bk-name', name)
  await page.fill('#bk-phone', phoneLocal)
  if (opts.email !== false) await page.fill('#bk-email', 'e2e-patient@example.com')
  await page.fill('#bk-previous', 'Coconut oil and an anti-dandruff shampoo for two months.')
  await page.fill('#bk-concern', 'Hair fall from the crown for six months, worse after a fever.')
  if (opts.photo) {
    await page.setInputFiles('#bk-photos', { name: 'scalp.png', mimeType: 'image/png', buffer: PHOTO })
    await expect(page.getByText('1 photo(s) attached')).toBeVisible()
  }
  await page.locator('input[name=consent]').check()
  await page.getByRole('button', { name: 'Continue to date & time' }).click()
  await expect(page.getByRole('heading', { name: 'Your details' })).toHaveCount(0)
}

/** Pick a bookable date a little ahead (avoids today's lead time) and a random free slot on it. */
async function pickSlot(page: Page, dateIndex: number): Promise<string> {
  const dates = page.locator('[role=list] a[role=listitem]')
  await expect(dates.first()).toBeVisible()
  const count = await dates.count()
  await dates.nth(Math.min(dateIndex, count - 1)).click()
  await page.waitForURL(/date=/)
  const slots = page.locator('a[aria-label^="Book "]')
  await expect(slots.first()).toBeVisible()
  const n = await slots.count()
  const slot = slots.nth(Math.floor(Math.random() * n))
  const label = (await slot.innerText()).trim()
  await slot.click()
  await page.waitForURL(/time=/)
  return label
}

test('patient books a pay-later consultation, then reschedules and cancels it', async ({ page }) => {
  const phone = testPhone()

  // ---- 1. details first: saved straight away, before any time is chosen
  await page.goto('/en/book')
  await expect(page.getByRole('heading', { level: 1, name: 'Book a consultation' })).toBeVisible()
  await giveDetails(page, 'E2E Booking Patient', phone.local, { photo: true })
  const [lead] = await sql<{ id: string; kind: string; status: string; email: string; previous_treatment: string; message: string; intake_photos: string }>(
    `select id, kind, status, email, previous_treatment, message, intake_photos from enquiries where phone = ?`,
    [phone.e164],
  )
  expect(lead).toMatchObject({ kind: 'booking', status: 'new', email: 'e2e-patient@example.com', previous_treatment: expect.stringContaining('Coconut oil') })
  // The photo is stored privately with the enquiry, never under the public uploads.
  const leadPhotos = JSON.parse(lead.intake_photos) as string[]
  expect(leadPhotos).toHaveLength(1)
  expect(leadPhotos[0]).toMatch(new RegExp(`^intake/${lead.id}/.+\\.webp$`))

  // ---- then the consultation, a time, and payment
  await page.getByRole('listitem').filter({ hasText: 'Hair & Scalp Consultation' }).getByRole('link', { name: /Choose/ }).click()
  await page.waitForURL(/service=hair-consultation/)
  await pickSlot(page, 3 + Math.floor(Math.random() * 6))
  await expect(page.getByRole('heading', { name: 'Confirm and pay' })).toBeVisible()
  await expect(page.getByText('E2E Booking Patient', { exact: true }).first()).toBeVisible()
  await page.locator('input[name=payment][value=at_clinic]').check()
  await page.getByRole('button', { name: 'Confirm booking' }).click()

  await page.waitForURL(/\/en\/book\/confirmed\?ref=/)
  await expect(page.getByRole('heading', { name: /You're booked, E2E/ })).toBeVisible()
  const ref = new URL(page.url()).searchParams.get('ref')!
  await expect(page.getByText(ref).first()).toBeVisible()
  await expect(page.getByText(/Please pay ₹500 before your consultation/)).toBeVisible()

  const [row] = await sql<{ id: string; status: string; payment_mode: string; locale: string; previous_treatment: string; intake_photos: string }>(
    `select a.id, a.status, a.payment_mode, a.locale, a.previous_treatment, a.intake_photos from appointments a where a.ref = ?`,
    [ref],
  )
  expect(row).toMatchObject({ status: 'confirmed', payment_mode: 'at_clinic', locale: 'en', previous_treatment: expect.stringContaining('Coconut oil') })
  // The appointment carries the intake, and the enquiry is booked and linked to it.
  expect(JSON.parse(row.intake_photos)).toEqual(leadPhotos)
  const [booked] = await sql<{ status: string; appointment_id: string }>(`select status, appointment_id from enquiries where id = ?`, [lead.id])
  expect(booked).toEqual({ status: 'booked', appointment_id: row.id })
  // Messages are sent after the response; wait for the WhatsApp log row.
  await expect
    .poll(async () => (await sql(`select 1 from notification_log where appointment_id = ? and template = 'booking_received'`, [row.id])).length)
    .toBeGreaterThan(0)

  // ---- 2. reschedule from the manage link
  await page.getByRole('link', { name: 'Reschedule or cancel' }).first().click()
  await page.waitForURL(/\/en\/appointment\//)
  await expect(page.getByRole('heading', { level: 1, name: 'Your appointment' })).toBeVisible()
  const manageUrl = page.url()
  await page.locator('#reschedule').getByRole('link', { name: 'Reschedule' }).click()
  await page.waitForURL(/r=1/)
  const dates = page.locator('#reschedule [role=list] a[role=listitem]')
  await dates.nth(Math.min(2, (await dates.count()) - 1)).click()
  await page.waitForURL(/date=/)
  const slots = page.locator('#reschedule a[aria-label^="Book "]')
  await slots.nth(Math.floor(Math.random() * (await slots.count()))).click()
  await page.waitForURL(/time=/)
  await page.getByRole('button', { name: 'Confirm new time' }).click()
  await page.waitForURL(/done=moved/)
  await expect(page.getByText(/Done\. Your appointment is now on/)).toBeVisible()

  const moved = await sql<{ id: string; status: string; rescheduled_from: string | null }>(
    `select id, status, rescheduled_from from appointments where rescheduled_from = ?`,
    [row.id],
  )
  expect(moved).toHaveLength(1)
  expect(moved[0].status).toBe('confirmed')
  const [old] = await sql<{ status: string; cancel_reason: string }>(`select status, cancel_reason from appointments where id = ?`, [row.id])
  expect(old).toMatchObject({ status: 'cancelled', cancel_reason: 'rescheduled' })

  // The same private link keeps working for the moved booking.
  await page.goto(manageUrl)
  await expect(page.locator('article').getByText('Confirmed', { exact: true })).toBeVisible()

  // ---- 3. cancel
  await page.getByText('Cancel appointment', { exact: true }).first().click()
  await expect(page.getByText(/nothing to pay or refund/i)).toBeVisible()
  await page.locator('#cancel-reason').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Yes, cancel my appointment' }).click()
  await page.waitForURL(/done=cancelled/)
  await expect(page.getByText('Your appointment has been cancelled.')).toBeVisible()
  const [cancelled] = await sql<{ status: string; cancelled_by: string }>(`select status, cancelled_by from appointments where id = ?`, [moved[0].id])
  expect(cancelled).toMatchObject({ status: 'cancelled', cancelled_by: 'patient' })
})

test('a slot taken by someone else while the patient types is reported as "just taken"', async ({ page }) => {
  const phone = testPhone()
  await page.goto(BOOK)
  await giveDetails(page, 'E2E Second Patient', phone.local)
  await pickSlot(page, 8 + Math.floor(Math.random() * 6))
  const start = await page.locator('input[name=start]').inputValue()
  // Someone else books the same time while this patient is deciding how to pay.
  await insertBooking({ start, name: 'Other Patient', phone: testPhone().e164, paymentMode: 'at_clinic', source: 'phone', tokenHash: `e2e-race-${Date.now()}` })
  await page.locator('input[name=payment][value=at_clinic]').check()
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'that time was just taken' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pick another time' })).toBeVisible()
})

test('a patient who stops after giving their details is flagged to the front desk', async ({ page, request, browser }) => {
  const phone = testPhone()
  await page.goto(BOOK)
  // Email is optional: the phone number is how the clinic calls back.
  await giveDetails(page, 'E2E Unfinished Patient', phone.local, { email: false })
  await expect(page.getByRole('heading', { name: 'Pick a date & time' })).toBeVisible()
  // The patient leaves here. Half an hour later the follow-up job alerts the front desk once.
  const [lead] = await sql<{ id: string; status: string; email: string | null }>(`select id, status, email from enquiries where phone = ? and kind = 'booking'`, [phone.e164])
  expect(lead).toMatchObject({ status: 'new', email: null })
  await sql(`update enquiries set updated_at = ? where id = ?`, [new Date(Date.now() - 31 * 60_000).toISOString(), lead.id])
  expect((await request.post('/api/cron/booking-follow-ups')).status()).toBe(401)
  const res = await request.post('/api/cron/booking-follow-ups', { headers: { Authorization: `Bearer ${CRON_SECRET}` } })
  expect(res.status()).toBe(200)
  const [alerted] = await sql<{ followup_alerted_at: string | null }>(`select followup_alerted_at from enquiries where id = ?`, [lead.id])
  expect(alerted.followup_alerted_at).not.toBeNull()

  // Reception sees it in Enquiries, with the patient's concern and how far they got.
  const staff = await browser.newPage()
  try {
    await signIn(staff, 'reception@keshderma.local')
    await staff.goto(`/admin/enquiries/${lead.id}`)
    await expect(staff.getByRole('heading', { name: 'E2E Unfinished Patient' })).toBeVisible()
    await expect(staff.getByText('Online booking · no time chosen')).toBeVisible()
    await expect(staff.getByText(/Hair fall from the crown/)).toBeVisible()
    await expect(staff.getByText(/Coconut oil/)).toBeVisible()
  } finally {
    await staff.close()
  }

  // Coming back to /book later carries on from the saved details.
  await page.goto(BOOK)
  await expect(page.getByRole('heading', { name: 'Pick a date & time' })).toBeVisible()
})

test('reception books a walk-in and that time disappears from online booking', async ({ page, browser }) => {
  const phone = testPhone()
  await signIn(page, 'reception@keshderma.local')

  // A day 15–25 days ahead, Monday to Saturday, inside the 30-day online horizon. Clinic time is
  // Asia/Kolkata, UTC+5:30, so shift the clock by 330 minutes and read the date in UTC.
  const days = Array.from({ length: 11 }, (_, i) => new Date(Date.now() + 330 * 60_000 + (15 + i) * 86_400_000)).filter((day) => day.getUTCDay() !== 0)
  const d = days[Math.floor(Math.random() * days.length)].toISOString().slice(0, 10)

  await page.goto(`/admin/appointments/new?phone=${phone.local}&name=E2E%20Walk%20In`)
  await expect(page.getByRole('heading', { name: 'New walk-in or phone booking' })).toBeVisible()
  await expect(page.getByText(/New patient/)).toBeVisible()
  await page.fill('input[name=date]', d)
  await page.getByRole('button', { name: 'Show free times' }).click()
  await page.waitForURL(new RegExp(`date=${d}`))

  const chips = page.locator('form label:has(input[name=start])')
  await expect(chips.first()).toBeVisible()
  const chip = chips.nth(Math.floor(Math.random() * (await chips.count())))
  const label = (await chip.innerText()).trim()
  await chip.click()
  await expect(page.getByRole('textbox', { name: /Patient name/ })).toHaveValue('E2E Walk In')
  await page.getByText('Phone call', { exact: true }).click()
  await page.getByRole('button', { name: 'Create booking' }).click()
  await page.waitForURL(/\/admin\/appointments\/[0-9a-f-]{36}\?notice=created/, { timeout: 60_000 })
  await expect(page.getByText('Booking created.')).toBeVisible()

  const id = page.url().split('/admin/appointments/')[1].split('?')[0]
  const [appt] = await sql<{ status: string; source: string; payment_mode: string; created_by: string | null }>(
    `select status, source, payment_mode, created_by from appointments where id = ?`,
    [id],
  )
  expect(appt).toMatchObject({ status: 'confirmed', source: 'phone', payment_mode: 'at_clinic' })
  expect(appt.created_by).not.toBeNull()
  const audits = await sql(`select 1 from audit_log where entity = 'appointment' and entity_id = ? and action = 'appointment.create_staff'`, [id])
  expect(audits.length).toBe(1)

  // Online, the same time is shown as taken (not a link).
  const patient = await browser.newPage()
  await patient.goto(BOOK)
  await giveDetails(patient, 'E2E Looking Patient', testPhone().local)
  await patient.goto(`${BOOK}&date=${d}`)
  await expect(patient.getByRole('heading', { name: 'Pick a date & time' })).toBeVisible()
  await expect(patient.locator(`a[aria-label="Book ${label}"]`)).toHaveCount(0)
  await expect(patient.locator('span[aria-disabled="true"]', { hasText: label })).toHaveCount(1)
  await patient.close()
})
