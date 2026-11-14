import { test, expect as baseExpect, type Page } from '@playwright/test'
import { signIn, sql } from '../support/auth'

/**
 * Appointment booking end to end against the dev server and local database:
 *  1. a patient books a pay-at-clinic consultation on a phone and lands on the confirmation
 *  2. the patient reschedules, then cancels, from the private manage link
 *  3. reception books a walk-in, and that time is no longer offered online
 * WhatsApp/email run in "skipped" mode locally; their notification_log rows are asserted.
 * Every patient/appointment created here is removed in afterAll.
 */

const phones: string[] = []
function testPhone(): { local: string; e164: string } {
  const digits = `97${String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8)}`
  phones.push(`+91${digits}`)
  return { local: digits, e164: `+91${digits}` }
}

const BOOK = '/en/book?service=hair-consultation&mode=in_clinic'

// The shared dev server compiles on demand and other suites run alongside: be patient.
const expect = baseExpect.configure({ timeout: 30_000 })
test.describe.configure({ mode: 'serial', timeout: 240_000 })
test.use({ navigationTimeout: 60_000, actionTimeout: 30_000 })

test.beforeAll(async () => {
  // Booking forms and staff sign-in are rate limited; clear the local counters so repeated runs stay green.
  await sql(`delete from public.rate_limits where key like 'booking:%' or key like 'manage-%' or key like 'admin-login:%'`)
})

test.afterAll(async () => {
  if (!phones.length) return
  const ids = `(select a.id from public.appointments a join public.patients p on p.id = a.patient_id where p.phone = any($1))`
  await sql(`delete from public.notification_log where appointment_id in ${ids}`, [phones])
  await sql(`delete from public.payments where appointment_id in ${ids}`, [phones])
  await sql(`update public.appointments set rescheduled_from = null where id in ${ids}`, [phones])
  await sql(`delete from public.appointments where id in ${ids}`, [phones])
  await sql(`delete from public.patients where phone = any($1)`, [phones])
})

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

test('patient books a pay-at-clinic consultation, then reschedules and cancels it', async ({ page }) => {
  const phone = testPhone()

  // ---- 1. book
  await page.goto('/en/book')
  await expect(page.getByRole('heading', { level: 1, name: 'Book a consultation' })).toBeVisible()
  await page.getByRole('link', { name: /Visit the clinic/ }).first().click()
  await page.waitForURL(/service=hair-consultation/)
  await pickSlot(page, 3 + Math.floor(Math.random() * 6))

  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
  await page.fill('#bk-name', 'E2E Booking Patient')
  await page.fill('#bk-phone', phone.local)
  await page.locator('input[name=payment][value=at_clinic]').check()
  await page.locator('input[name=consent]').check()
  await page.getByRole('button', { name: 'Confirm booking' }).click()

  await page.waitForURL(/\/en\/book\/confirmed\?ref=/)
  await expect(page.getByRole('heading', { name: /You're booked, E2E/ })).toBeVisible()
  const ref = new URL(page.url()).searchParams.get('ref')!
  await expect(page.getByText(ref).first()).toBeVisible()
  await expect(page.getByText(/Please pay ₹500 at reception/)).toBeVisible()

  const [row] = await sql<{ id: string; status: string; payment_mode: string; locale: string }>(
    `select a.id, a.status, a.payment_mode, a.locale from public.appointments a where a.ref = $1`,
    [ref],
  )
  expect(row).toMatchObject({ status: 'confirmed', payment_mode: 'at_clinic', locale: 'en' })
  // Messages are sent after the response; wait for the WhatsApp log row.
  await expect
    .poll(async () => (await sql(`select 1 from public.notification_log where appointment_id = $1 and template = 'booking_received'`, [row.id])).length)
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
    `select id, status, rescheduled_from from public.appointments where rescheduled_from = $1`,
    [row.id],
  )
  expect(moved).toHaveLength(1)
  expect(moved[0].status).toBe('confirmed')
  const [old] = await sql<{ status: string; cancel_reason: string }>(`select status, cancel_reason from public.appointments where id = $1`, [row.id])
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
  const [cancelled] = await sql<{ status: string; cancelled_by: string }>(`select status, cancelled_by from public.appointments where id = $1`, [moved[0].id])
  expect(cancelled).toMatchObject({ status: 'cancelled', cancelled_by: 'patient' })
})

test('a slot taken by someone else while the patient types is reported as "just taken"', async ({ page }) => {
  const phone = testPhone()
  await page.goto(BOOK)
  await pickSlot(page, 8 + Math.floor(Math.random() * 6))
  const start = await page.locator('input[name=start]').inputValue()
  // Someone else books the same time while this patient is typing.
  await sql(
    `select id from public.book_appointment('11111111-1111-4111-8111-111111111111', '22222222-0000-4000-8000-000000000001', $1, 'in_clinic', 'Other Patient', $2, '', '', 'at_clinic', 'phone', 10, $3, null, null, 'en')`,
    [start, testPhone().e164, `e2e-race-${Date.now()}`],
  )
  await page.fill('#bk-name', 'E2E Second Patient')
  await page.fill('#bk-phone', phone.local)
  await page.locator('input[name=payment][value=at_clinic]').check()
  await page.locator('input[name=consent]').check()
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'that time was just taken' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pick another time' })).toBeVisible()
})

test('reception books a walk-in and that time disappears from online booking', async ({ page }) => {
  const phone = testPhone()
  await signIn(page, 'reception@keshderma.local')

  // A weekday 15–25 days ahead, inside the 30-day online horizon.
  const [{ d }] = await sql<{ d: string }>(
    `select to_char(d, 'YYYY-MM-DD') as d from generate_series((now() at time zone 'Asia/Kolkata')::date + 15, (now() at time zone 'Asia/Kolkata')::date + 25, interval '1 day') d
      where extract(dow from d) between 1 and 6 order by random() limit 1`,
  )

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
    `select status, source, payment_mode, created_by from public.appointments where id = $1`,
    [id],
  )
  expect(appt).toMatchObject({ status: 'confirmed', source: 'phone', payment_mode: 'at_clinic' })
  expect(appt.created_by).not.toBeNull()
  const audits = await sql(`select 1 from public.audit_log where entity = 'appointment' and entity_id = $1 and action = 'appointment.create_staff'`, [id])
  expect(audits.length).toBe(1)

  // Online, the same time is shown as taken (not a link).
  await page.goto(`${BOOK}&date=${d}`)
  await expect(page.getByRole('heading', { name: 'Pick a date & time' })).toBeVisible()
  await expect(page.locator(`a[aria-label="Book ${label}"]`)).toHaveCount(0)
  await expect(page.locator('span[aria-disabled="true"]', { hasText: label })).toHaveCount(1)
})
