import { test, expect as baseExpect, type Page } from '@playwright/test'
import sharp from 'sharp'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { DATA_DIR, placeholders, signIn, sql } from '../support/auth'

const RUN = `E2E-${Date.now().toString(36)}`

async function photo(label: string, color: string) {
  const svg = `<svg width="600" height="750"><rect width="600" height="750" fill="${color}"/><text x="300" y="380" font-size="48" text-anchor="middle" fill="#fff">${label}</text></svg>`
  return { name: `${label}.jpg`, mimeType: 'image/jpeg', buffer: await sharp(Buffer.from(svg)).jpeg().toBuffer() }
}

// The shared dev server can be slow while other suites run against it; allow for that.
const expect = baseExpect.configure({ timeout: 30_000 })
test.describe.configure({ timeout: 240_000 })

test.beforeEach(async () => {
  // The public form and staff logins are rate limited per IP (local test database only).
  await sql("delete from rate_limits where `key` like 'feedback:%' or `key` like 'admin-login:%'")
})

type CaseFiles = {
  id: string
  before_private_path: string | null
  after_private_path: string | null
  consent_doc_path: string | null
  before_public_url: string | null
  after_public_url: string | null
}

test.afterAll(async () => {
  await sql(`delete from testimonials where body like ? or display_name like ?`, [`%${RUN}%`, `%${RUN}%`])
  await sql(`delete from notification_log where template = 'staff_alert' and payload like ?`, [`%${RUN}%`])
  // Cases are deleted through the UI (which also removes their files); this only catches leftovers.
  const left = await sql<CaseFiles>(
    `select id, before_private_path, after_private_path, consent_doc_path, before_public_url, after_public_url
     from results_cases where json_unquote(json_extract(title, '$.en')) like ?`,
    [`%${RUN}%`],
  )
  if (left.length) {
    // Private files live in DATA_DIR/private/<path>; public ones are served from DATA_DIR/uploads at /uploads/<path>.
    const files = left.flatMap((c) => [c.before_private_path, c.after_private_path, c.consent_doc_path]).filter((f): f is string => Boolean(f))
    const publicPaths = left
      .flatMap((c) => [c.before_public_url, c.after_public_url])
      .filter((u): u is string => Boolean(u?.startsWith('/uploads/')))
      .map((u) => u.slice('/uploads/'.length))
    for (const f of files) rmSync(path.join(DATA_DIR, 'private', f), { force: true })
    for (const p of publicPaths) rmSync(path.join(DATA_DIR, 'uploads', p), { force: true })
    const ids = left.map((c) => c.id)
    await sql(`delete from results_cases where id in (${placeholders(ids)})`, ids)
  }
})

async function submitFeedback(page: Page, opts: { rating: number; word: string; name: string; body: string; consent: boolean }) {
  // Wait for hydration: typing into controlled fields before React takes over gets reset.
  await page.goto('/en/feedback', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1, name: 'How was your consultation?' })).toBeVisible()
  await page.getByRole('radio', { name: `${opts.rating} of 5 stars, ${opts.word}` }).check({ force: true })
  await page.getByLabel('Tell us about your experience').fill(opts.body)
  await page.getByLabel('Name to show').fill(opts.name)
  await page.getByLabel('City (optional)').fill('Jaipur')
  if (opts.consent) await page.getByLabel('You may publish my feedback on the website').check()
  await page.getByRole('button', { name: 'Send feedback' }).click()
  await expect(page.getByRole('heading', { name: 'Thank you for your feedback' })).toBeVisible()
}

test.describe('post-visit feedback', () => {
  test('validates the form before sending', async ({ page }) => {
    await page.goto('/en/feedback')
    await page.getByRole('button', { name: 'Send feedback' }).click()
    // (Next.js also renders an empty role="alert" route announcer.)
    await expect(page.getByRole('alert').filter({ hasText: 'Please check the highlighted fields.' })).toBeVisible()
    await expect(page.getByText('Choose a rating from 1 to 5 stars.')).toBeVisible()
    await expect(page.getByText('Enter the name you would like shown.')).toBeVisible()
  })

  test('consented feedback goes to Pending, and once approved appears on /testimonials', async ({ page }, info) => {
    const name = `${RUN}-${info.project.name} K.`
    const body = `Friendly staff and a clear plan. ${RUN} ${info.project.name}`
    await submitFeedback(page, { rating: 5, word: 'Excellent', name, body, consent: true })
    await expect(page.getByText('As you allowed, we may publish it on the website after review.')).toBeVisible()

    // Not public until a staff member approves it.
    await page.goto('/en/testimonials')
    await expect(page.getByText(body)).toHaveCount(0)

    await signIn(page, 'editor@keshderma.local')
    await page.goto('/admin/feedback?tab=pending')
    const item = page.locator('li').filter({ hasText: body })
    await expect(item).toBeVisible()
    await expect(item.getByText('Publish consent')).toBeVisible()
    await item.getByRole('button', { name: 'Approve' }).click()
    await expect(page.locator('li').filter({ hasText: body })).toHaveCount(0)

    await page.goto('/admin/feedback?tab=approved')
    await expect(page.locator('li').filter({ hasText: body })).toBeVisible()

    await page.goto('/en/testimonials')
    // The list streams behind Suspense; until it swaps in, the fallback grid holds a second copy.
    await expect(page.getByText(body).first()).toBeVisible()
    await expect(page.getByText(name).first()).toBeVisible()
  })

  test('private feedback cannot be approved, and a low rating alerts the front desk', async ({ page }, info) => {
    const body = `Waited too long. ${RUN} low ${info.project.name}`
    await submitFeedback(page, { rating: 2, word: 'Fair', name: `${RUN} P.`, body, consent: false })
    await expect(page.getByText('We are sorry your consultation was not what it should have been.')).toBeVisible()
    await expect(page.getByText('We will keep it private and use it to improve our care.')).toBeVisible()

    // The staff alert is sent after the response; give it a moment.
    await expect
      .poll(async () => (await sql<{ n: number }>(`select count(*) as n from notification_log where template = 'staff_alert' and payload like ?`, [`%${RUN} P.%`]))[0].n)
      .toBeGreaterThan(0)

    await signIn(page, 'reception@keshderma.local')
    await page.goto('/admin/feedback?tab=pending')
    const item = page.locator('li').filter({ hasText: body })
    await expect(item.getByText('Private: no consent')).toBeVisible()
    await expect(item.getByText('Follow up')).toBeVisible()
    await expect(item.getByRole('button', { name: 'Approve' })).toBeDisabled()
  })
})

test.describe('before / after cases', () => {
  test('editors cannot open the before/after screen', async ({ page }) => {
    await signIn(page, 'editor@keshderma.local')
    const res = await page.goto('/admin/results')
    expect(res?.status()).toBe(403)
  })

  test('a case cannot be published until written consent is recorded; withdrawal takes it down', async ({ page }, info) => {
    test.setTimeout(300_000)
    const title = `${RUN} ${info.project.name} hair fall case`
    await signIn(page, 'doctor@keshderma.local')

    await page.goto('/admin/results/new')
    await page.getByLabel('Title (English)').fill(title)
    await page.getByLabel('Duration (weeks)').fill('12')
    await page.getByRole('button', { name: 'Create case' }).click()
    await page.waitForURL(/\/admin\/results\/[0-9a-f-]{36}$/)

    const toggle = page.getByRole('switch', { name: 'Show on the website' })
    await expect(toggle).toBeDisabled()
    await expect(page.getByText('Publishing is disabled until consent is complete')).toBeVisible()

    // Photos alone are not enough.
    await page.locator('#upload-before').setInputFiles(await photo('BEFORE', '#7a5a43'))
    await expect(page.getByRole('img', { name: 'Before (private)' })).toBeVisible()
    await page.locator('#upload-after').setInputFiles(await photo('AFTER', '#4c8a2f'))
    await expect(page.getByRole('img', { name: 'After (private)' })).toBeVisible()
    await expect(toggle).toBeDisabled()
    await expect(page.getByText('Upload the signed consent form.')).toBeVisible()
    await expect(page.getByText('Confirm that the signed consent form is on file.')).toBeVisible()

    // Consent details without the signed form are still not enough.
    await page.getByLabel('Signed consent form is on file').check()
    await page.getByLabel('Date signed').fill('2026-11-01')
    await page.getByLabel('This website').check()
    await page.getByRole('button', { name: 'Save consent details' }).click()
    await expect(page.getByText('Consent details saved.')).toBeVisible()
    await expect(toggle).toBeDisabled()
    await expect(page.getByText('Upload the signed consent form.')).toBeVisible()

    await page.locator('#upload-consent').setInputFiles(await photo('CONSENT', '#ffffff'))
    await expect(page.getByRole('link', { name: 'View signed consent form' })).toBeVisible()
    await expect(toggle).toBeEnabled()

    await toggle.click()
    await expect(page.getByText('Published. The case is now on the Results page.')).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')

    const pub = await page.context().newPage()
    await pub.goto('/en/results')
    await expect(pub.getByRole('heading', { name: title })).toBeVisible()
    await expect(pub.getByRole('slider').first()).toBeVisible()

    page.on('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Withdraw consent' }).click()
    await expect(page.getByText('The patient withdrew consent on')).toBeVisible()
    await expect(toggle).toBeDisabled()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    // Raw SQL returns booleans as 0/1.
    const [row] = await sql<{ published: number; before_public_url: string | null; withdrawn: number }>(
      `select published, before_public_url, consent_withdrawn_at is not null as withdrawn from results_cases where json_unquote(json_extract(title, '$.en')) = ?`,
      [title],
    )
    expect(row).toEqual({ published: 0, before_public_url: null, withdrawn: 1 })

    await pub.goto('/en/results')
    await expect(pub.getByRole('heading', { name: title })).toHaveCount(0)
    await pub.close()

    // Clean up through the UI so the private photos and consent form are deleted too.
    await page.getByRole('button', { name: 'Delete case' }).click()
    await page.locator('dialog input[name=confirm]').fill('DELETE')
    await page.locator('dialog').getByRole('button', { name: 'Delete permanently' }).click()
    await page.waitForURL((u) => u.pathname === '/admin/results')
  })
})
