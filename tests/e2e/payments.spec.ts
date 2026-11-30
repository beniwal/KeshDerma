import { createHash, createHmac, randomBytes } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { DATA_DIR, placeholders, signIn, signInOwner, sql } from '../support/auth'
import { insertBooking } from '../support/booking'

/**
 * Payments in mock mode (no Razorpay keys locally): the development simulator drives the same
 * processing path as the Razorpay webhook. Every row created here is removed in afterAll.
 */
// Development-only webhook secret used by mock mode (src/lib/razorpay/config.ts).
const MOCK_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || envLocal().RAZORPAY_WEBHOOK_SECRET || 'kd_mock_webhook_secret_development_only'

const run = `${Date.now().toString(36)}${randomBytes(2).toString('hex')}`
const created = { appointments: [] as string[], phones: [] as string[], payments: [] as string[], providerIds: [] as string[] }

function uniquePhone(): string {
  const phone = `+9198${String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8)}`
  created.phones.push(phone)
  return phone
}

/** A held online booking, with the raw manage token the booking browser keeps in its cookie. */
async function heldAppointment(name: string): Promise<{ id: string; ref: string; phone: string; token: string }> {
  const phone = uniquePhone()
  const token = randomBytes(32).toString('base64url')
  for (let attempt = 0; attempt < 8; attempt++) {
    // A far-future slot on a random half hour, so parallel runs and other suites do not collide.
    const start = new Date(Date.UTC(2027, 5, 1, 4, 30) + Math.floor(Math.random() * 4000) * 30 * 60_000)
    try {
      const row = await insertBooking({
        start,
        name,
        phone,
        email: `${phone.slice(1)}@example.com`,
        paymentMode: 'online',
        source: 'online',
        holdMinutes: 10,
        tokenHash: createHash('sha256').update(token).digest('hex'),
      })
      created.appointments.push(row.id)
      return { ...row, phone, token }
    } catch (err) {
      if (!String(err).includes('appointments_no_overlap')) throw err
    }
  }
  throw new Error('Could not find a free test slot')
}

function envLocal(): Record<string, string> {
  try {
    const text = readFileSync(path.join(process.cwd(), '.env.local'), 'utf8')
    return Object.fromEntries(
      text
        .split('\n')
        .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => !!m)
        .map((m) => [m[1], m[2].replace(/^"|"$/g, '')]),
    )
  } catch {
    return {}
  }
}

// Serial: the admin tests share a payment. Generous timeouts: the dev server compiles on first hit.
test.describe.configure({ mode: 'serial', timeout: 180_000 })

test.afterAll(async () => {
  const appts = created.appointments
  const pays = await sql<{ id: string; razorpay_order_id: string | null; razorpay_payment_id: string | null; razorpay_payment_link_id: string | null }>(
    `select id, razorpay_order_id, razorpay_payment_id, razorpay_payment_link_id from payments
      where appointment_id in (${placeholders(appts)}) or id in (${placeholders(created.payments)})
         or patient_id in (select id from patients where phone in (${placeholders(created.phones)}))`,
    [...appts, ...created.payments, ...created.phones],
  )
  const payIds = pays.map((p) => p.id)
  const providerIds = [...created.providerIds, ...pays.flatMap((p) => [p.razorpay_order_id, p.razorpay_payment_id, p.razorpay_payment_link_id])].filter(
    (v): v is string => !!v,
  )
  const byPaymentOrAppt = `(payment_id in (${placeholders(payIds)}) or appointment_id in (${placeholders(appts)}))`
  const pdfs = await sql<{ pdf_path: string | null }>(`select pdf_path from invoices where ${byPaymentOrAppt}`, [...payIds, ...appts])
  // Invoice PDFs are private files in DATA_DIR/private/<pdf_path>.
  for (const p of pdfs.map((r) => r.pdf_path).filter((p): p is string => !!p)) rmSync(path.join(DATA_DIR, 'private', p), { force: true })
  await sql(`delete from invoices where kind = ? and ${byPaymentOrAppt}`, ['credit_note', ...payIds, ...appts])
  await sql(`delete from invoices where ${byPaymentOrAppt}`, [...payIds, ...appts])
  await sql(
    `delete from notification_log where appointment_id in (${placeholders(appts)}) or payment_id in (${placeholders(payIds)}) or recipient in (${placeholders(created.phones)})`,
    [...appts, ...payIds, ...created.phones],
  )
  if (providerIds.length) {
    await sql(`delete from payment_events where ${providerIds.map(() => 'instr(payload, ?) > 0').join(' or ')}`, providerIds)
  }
  const entityIds = [...payIds, ...appts]
  await sql(`delete from audit_log where entity_id in (${placeholders(entityIds)})`, entityIds)
  await sql(`delete from payments where id in (${placeholders(payIds)})`, payIds)
  await sql(`delete from appointments where id in (${placeholders(appts)})`, appts)
  await sql(`delete from patients where phone in (${placeholders(created.phones)})`, created.phones)
})

test.describe('patient payment page (mock Razorpay)', () => {
  test('a failed attempt keeps the hold; retry succeeds, confirms the booking and issues an invoice', async ({ page, request }) => {
    const appt = await heldAppointment('E2E Pay Patient')
    await page.goto(`/en/pay/${appt.ref}`)
    await expect(page.getByTestId('checkout-panel')).toBeVisible()
    await expect(page.getByTestId('checkout-amount')).toHaveText('₹500')
    await expect(page.getByTestId('mock-simulator')).toContainText('Development payment simulator')
    await expect(page.getByTestId('hold-countdown')).toHaveText(/^\d\d:\d\d$/, { timeout: 30_000 })

    // 1. Simulated failure: friendly message, the payment is failed, the hold is kept.
    await page.getByRole('button', { name: 'Simulate failure' }).click()
    await expect(page.getByTestId('checkout-notice')).toContainText('did not go through')
    const [failed] = await sql<{ status: string; attempts: number; failure_reason: string }>(
      'select status, attempts, failure_reason from payments where appointment_id = ?',
      [appt.id],
    )
    expect(failed).toMatchObject({ status: 'failed', attempts: 1 })
    expect((await sql<{ status: string }>('select status from appointments where id = ?', [appt.id]))[0].status).toBe('held')

    // 2. Retry on the same order succeeds.
    await page.getByRole('button', { name: 'Simulate success' }).click()
    await page.waitForURL(/\/en\/pay\/[A-Z0-9]+\?paid=1/, { timeout: 60_000 })
    await expect(page.getByTestId('pay-paid')).toContainText('Payment received')

    const pays = await sql<{ id: string; status: string; method: string; razorpay_order_id: string; receipt_sent_at: string | null }>(
      'select id, status, method, razorpay_order_id, receipt_sent_at from payments where appointment_id = ?',
      [appt.id],
    )
    expect(pays).toHaveLength(1)
    expect(pays[0]).toMatchObject({ status: 'captured', method: 'upi' })
    expect(pays[0].razorpay_order_id).toMatch(/^mock_order_/)
    expect((await sql<{ status: string }>('select status from appointments where id = ?', [appt.id]))[0].status).toBe('confirmed')

    const events = await sql<{ event: string; processed_at: string | null }>(
      'select event, processed_at from payment_events where payload like ? order by received_at',
      [`%${pays[0].razorpay_order_id}%`],
    )
    expect(events.map((e) => e.event)).toEqual(['payment.failed', 'payment.captured', 'order.paid'])
    expect(events.every((e) => e.processed_at)).toBe(true)

    // Invoice (exactly one, even though two capture events arrived) and the receipt.
    await expect
      .poll(async () => (await sql('select id from invoices where payment_id = ?', [pays[0].id])).length, { timeout: 15_000 })
      .toBe(1)
    const [inv] = await sql<{ number: string; pdf_path: string | null; total_paise: number }>(
      'select number, pdf_path, total_paise from invoices where payment_id = ?',
      [pays[0].id],
    )
    expect(inv.number).toMatch(/^KDC\/\d{4}-\d{2}\/\d{4,}$/)
    expect(inv.total_paise).toBe(50000)
    expect(inv.pdf_path).toMatch(/^invoices\/\d{4}-\d{2}\/KDC-\d{4}-\d{2}-\d{4,}\.pdf$/)
    const receipts = await sql<{ channel: string }>("select channel from notification_log where payment_id = ? and template = 'payment_received'", [pays[0].id])
    expect(receipts.map((r) => r.channel).sort()).toEqual(['email', 'whatsapp'])

    // With only the ref (another browser), the page lists no invoice links.
    await page.reload()
    await expect(page.getByTestId('pay-paid')).toBeVisible()
    await expect(page.getByTestId('pay-documents')).toHaveCount(0)

    // The browser that booked keeps the manage token in a cookie; it sees the signed download link.
    await page.context().addCookies([{ name: 'kd_bk', value: `${appt.ref}.${appt.token}`, url: page.url() }])
    await page.reload()
    const link = page.getByTestId('pay-documents').getByRole('link', { name: 'Download PDF' })
    await expect(link).toBeVisible()
    const res = await request.get((await link.getAttribute('href'))!)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('application/pdf')
    expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-')

    // Without a token (and no staff session) the invoice is not public.
    const anon = await request.get(`/api/invoices/${(await link.getAttribute('href'))!.split('/api/invoices/')[1].split('?')[0]}`, { maxRedirects: 0 })
    expect([303, 307, 401, 403]).toContain(anon.status())
  })

  test('an expired hold explains what happened and links back to booking (Hindi)', async ({ page }) => {
    const appt = await heldAppointment('E2E Expired')
    await sql("update appointments set hold_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 minute') where id = ?", [appt.id])
    await page.goto(`/hi/pay/${appt.ref}`)
    const card = page.getByTestId('pay-expired')
    await expect(card).toBeVisible()
    await expect(card.getByRole('link', { name: 'नया स्लॉट चुनें' })).toHaveAttribute('href', '/hi/book?service=hair-consultation')
    await expect(page.getByTestId('checkout-panel')).toHaveCount(0)
  })

  test('unknown booking refs show a friendly not-found state', async ({ page }) => {
    await page.goto('/en/pay/ZZZZ0000')
    await expect(page.getByTestId('pay-not-found')).toBeVisible()
  })
})

test.describe('Razorpay webhook', () => {
  test('rejects bad signatures and processes each event id once', async ({ request }) => {
    const body = JSON.stringify({
      entity: 'event',
      event: 'payment.failed',
      payload: { payment: { entity: { id: `pay_e2e${run}`, entity: 'payment', amount: 100, currency: 'INR', status: 'failed', order_id: `order_e2e${run}`, method: 'upi', created_at: 0 } } },
      created_at: 0,
    })
    created.providerIds.push(`order_e2e${run}`)
    const bad = await request.post('/api/razorpay/webhook', { data: body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'deadbeef', 'x-razorpay-event-id': `evt_e2e_${run}` } })
    expect(bad.status()).toBe(401)

    const sig = createHmac('sha256', MOCK_WEBHOOK_SECRET).update(body).digest('hex')
    const headers = { 'content-type': 'application/json', 'x-razorpay-signature': sig, 'x-razorpay-event-id': `evt_e2e_${run}` }
    const first = await request.post('/api/razorpay/webhook', { data: body, headers })
    expect(first.status()).toBe(200)
    expect(await first.json()).toMatchObject({ ok: true, status: 'processed' })
    const again = await request.post('/api/razorpay/webhook', { data: body, headers })
    expect(await again.json()).toMatchObject({ ok: true, status: 'duplicate' })
    const rows = await sql('select id from payment_events where id = ?', [`evt_e2e_${run}`])
    expect(rows).toHaveLength(1)
    await sql('delete from payment_events where id = ?', [`evt_e2e_${run}`])
  })
})

test.describe('admin: payment links and refunds', () => {
  test.skip(({ isMobile }) => isMobile, 'Admin money flows run once, on desktop.')
  let linkPaymentId = ''

  test('reception creates a payment link, sent on WhatsApp, and it can be paid', async ({ page }) => {
    const phone = uniquePhone()
    await signIn(page, 'reception@keshderma.local')
    await page.goto('/admin/payments/links/new')
    await page.fill('input[name=name]', 'E2E Link Patient')
    await page.fill('input[name=phone]', phone.slice(3))
    await page.fill('input[name=amount]', '750')
    await page.fill('textarea[name=purpose]', 'Follow-up consultation fee')
    await page.getByRole('button', { name: 'Create and send link' }).click()
    await expect(page).toHaveURL(/\/admin\/payments\/[0-9a-f-]{36}\?notice=link_sent/, { timeout: 120_000 })
    await expect(page.getByTestId('admin-notice')).toContainText('Payment link created')
    linkPaymentId = page.url().match(/payments\/([0-9a-f-]{36})/)![1]
    created.payments.push(linkPaymentId)

    const [row] = await sql<{ status: string; amount_paise: number; razorpay_payment_link_id: string; payment_link_url: string }>(
      'select status, amount_paise, razorpay_payment_link_id, payment_link_url from payments where id = ?',
      [linkPaymentId],
    )
    expect(row).toMatchObject({ status: 'created', amount_paise: 75000 })
    expect(row.razorpay_payment_link_id).toMatch(/^mock_plink_/)
    expect(row.payment_link_url).toMatch(/^https:\/\/rzp\.io\/i\//)
    const [wa] = await sql<{ payload: string }>(
      "select payload from notification_log where payment_id = ? and template = 'payment_link' and channel = 'whatsapp'",
      [linkPaymentId],
    )
    // Raw SQL returns JSON columns as text.
    const waPayload = JSON.parse(wa.payload) as { params: string[]; buttonUrlSuffix: string }
    expect(waPayload.params).toEqual(['E2E Link Patient', '₹750', 'Follow-up consultation fee'])
    expect(waPayload.buttonUrlSuffix).toBe(row.payment_link_url.replace('https://rzp.io/', ''))

    // Reception cannot refund.
    await expect(page.getByTestId('refund-form')).toHaveCount(0)

    // Development: the patient pays the link (payment_link.paid through the webhook path).
    await page.getByRole('button', { name: 'Simulate patient paid (dev)' }).click()
    await expect(page).toHaveURL(/notice=link_paid/, { timeout: 120_000 })
    const [paid] = await sql<{ status: string }>('select status from payments where id = ?', [linkPaymentId])
    expect(paid.status).toBe('captured')
    await expect.poll(async () => (await sql("select id from invoices where payment_id = ? and kind = 'invoice'", [linkPaymentId])).length).toBe(1)

    await page.goto('/admin/payments?tab=links')
    await expect(page.getByText('Follow-up consultation fee').first()).toBeVisible()
  })

  test('the owner refunds it in full and a credit note is issued', async ({ page }) => {
    test.skip(!linkPaymentId, 'needs the payment from the previous test')
    // signInOwner re-enrols two-factor; a concurrent owner sign-in from another suite can collide, so retry once.
    await signInOwner(page).catch(() => signInOwner(page))
    await page.goto(`/admin/payments/${linkPaymentId}`)
    const form = page.getByTestId('refund-form')
    await expect(form).toBeVisible()
    await form.locator('textarea[name=reason]').fill('E2E refund check')
    await form.locator('input[name=confirm]').check()
    await form.getByRole('button', { name: 'Issue refund' }).click()
    await expect(page).toHaveURL(/notice=refunded/, { timeout: 120_000 })
    await expect(page.getByTestId('refund-list')).toContainText('₹750')

    const [p] = await sql<{ status: string; refunded_paise: number }>('select status, refunded_paise from payments where id = ?', [linkPaymentId])
    expect(p).toMatchObject({ status: 'refunded', refunded_paise: 75000 })
    const [r] = await sql<{ status: string; razorpay_refund_id: string }>('select status, razorpay_refund_id from refunds where payment_id = ?', [linkPaymentId])
    expect(r.status).toBe('processed')
    expect(r.razorpay_refund_id).toMatch(/^mock_rfnd_/)
    const [cn] = await sql<{ number: string; total_paise: number }>("select number, total_paise from invoices where payment_id = ? and kind = 'credit_note'", [linkPaymentId])
    expect(cn.number).toMatch(/^KDC\/CN\/\d{4}-\d{2}\/\d{4,}$/)
    expect(cn.total_paise).toBe(75000)
    const audit = await sql<{ action: string }>("select action from audit_log where entity = 'refund' and actor_email = 'owner@keshderma.local' order by id desc limit 1")
    expect(audit[0]?.action).toBe('refund.create')
  })
})
