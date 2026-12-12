import { test, expect, type Page } from '@playwright/test'
import { signIn, sql } from '../support/auth'

async function jsonLd(page: Page): Promise<Record<string, unknown>[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  return blocks.flatMap((b) => {
    const parsed = JSON.parse(b) as Record<string, unknown> | Record<string, unknown>[]
    return Array.isArray(parsed) ? parsed : [parsed]
  })
}

const types = (items: Record<string, unknown>[]) => items.map((i) => i['@type'])

test.describe('condition and treatment pages', () => {
  test('a condition page renders in English and Hindi with FAQPage JSON-LD', async ({ page }) => {
    await page.goto('/en/conditions/acne')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Acne treatment online')
    await expect(page.getByRole('link', { name: 'Book a consultation' }).first()).toHaveAttribute('href', '/en/book?service=skin-consultation')
    await expect(page.getByRole('heading', { name: 'Acne, rosacea or folliculitis?' })).toBeVisible()
    await expect(page.getByText('This page', { exact: true })).toBeVisible()
    await expect(page.getByRole('main').getByText(/not a substitute for a consultation/)).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/conditions\/acne$/)

    let ld = await jsonLd(page)
    expect(types(ld)).toEqual(expect.arrayContaining(['FAQPage', 'BreadcrumbList', 'MedicalWebPage']))
    const faq = ld.find((i) => i['@type'] === 'FAQPage') as { mainEntity: { name: string }[] }
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(3)
    const condition = ld.find((i) => i['@type'] === 'MedicalWebPage') as { about: { '@type': string; alternateName: string } }
    expect(condition.about['@type']).toBe('MedicalCondition')
    expect(condition.about.alternateName).toContain('Yauvan Pidika')

    // FAQ accordion opens.
    await page.getByText('Will oily food give me pimples?').click()
    await expect(page.getByText(/Diet is one of several factors/)).toBeVisible()

    await page.goto('/hi/conditions/acne')
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('मुँहासों का उपचार')
    await expect(page.getByText('यह पृष्ठ अभी हिन्दी में उपलब्ध नहीं है', { exact: false })).toHaveCount(0)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/hi\/conditions\/acne$/)
    ld = await jsonLd(page)
    const faqHi = ld.find((i) => i['@type'] === 'FAQPage') as { mainEntity: { name: string }[] }
    expect(faqHi.mainEntity[0].name).toMatch(/[ऀ-ॿ]/)
  })

  test('index and treatment pages list both care lines and link to booking', async ({ page }) => {
    await page.goto('/en/conditions')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hair and skin conditions')
    // The starter's 4 + 4, the 1 + 10 Kshudra Roga pages from the 2026-12 online-practice release,
    // and the 2 + 2 pages from the 2026-12 SEO release.
    await expect(page.locator('#kesh li')).toHaveCount(7)
    await expect(page.locator('#derma li')).toHaveCount(16)
    // Body maps: Male, Female and Child tabs.
    await page.getByRole('tab', { name: 'Female' }).click()
    await expect(page.getByRole('tab', { name: 'Female' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel').getByRole('img')).toHaveAttribute('src', /female/)

    await page.goto('/en/treatments/nasya')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Nasya therapy in New Delhi')
    await expect(page.getByRole('link', { name: 'Book a consultation' }).first()).toHaveAttribute('href', '/en/book?service=hair-consultation')
    await expect(page.getByRole('heading', { name: 'Not suitable, or check with the doctor first' })).toBeVisible()
    const ld = await jsonLd(page)
    const therapy = ld.find((i) => i['@type'] === 'MedicalWebPage') as { about: { '@type': string; contraindication: string[] } }
    expect(therapy.about['@type']).toBe('MedicalTherapy')
    expect(therapy.about.contraindication.length).toBeGreaterThan(0)

    await page.goto('/hi/treatments')
    await expect(page.locator('#derma li')).toHaveCount(3)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('आयुर्वेदिक थेरेपी')
  })

  test('an unknown slug shows the not-found page', async ({ page }) => {
    await page.goto('/en/conditions/not-a-real-condition')
    await expect(page.getByText('404', { exact: true })).toBeVisible()
  })
})

test.describe('admin content editor', () => {
  // One sign-in per run (the admin login is rate limited); the editor UI is desktop-first.
  test.skip(({ isMobile }) => isMobile, 'Runs on the desktop project only')

  let original: { id: string; summary: string } | undefined

  test.afterAll(async () => {
    // Safety net: never leave the seeded page edited if the in-test restore did not finish.
    if (original) await sql(`update content_pages set summary = ? where id = ? and summary <> ?`, [original.summary, original.id, original.summary])
  })

  test('the editor edits a summary and sees it on the public page', async ({ page }) => {
    // The dev server is shared with other suites, so allow for slow compiles.
    test.setTimeout(240_000)
    const [row] = await sql<{ id: string; summary: string }>(
      `select id, summary from content_pages where type = 'condition' and slug = 'acne' and locale = 'en'`,
    )
    original = row
    const marker = `E2E check ${Date.now()}`
    await signIn(page, 'editor@keshderma.local')

    // The dashboard's "needs review" link lands on a filtered list.
    await page.goto('/admin/content/pages?review=1')
    await expect(page.getByText('Showing pages waiting for the doctor’s review')).toBeVisible()

    const save = async (summary: string) => {
      await page.goto(`/admin/content/pages/${row.id}`)
      const field = page.locator('textarea[name=summary]')
      // Retry until hydration has settled and the controlled field holds exactly the new text.
      await expect(async () => {
        await field.fill(summary)
        await expect(field).toHaveValue(summary, { timeout: 1_000 })
      }).toPass({ timeout: 30_000 })
      await page.getByRole('button', { name: 'Save changes' }).click()
      await expect(page.getByRole('status').filter({ hasText: /^Saved\./ })).toBeVisible({ timeout: 30_000 })
    }

    try {
      await save(`${marker}. ${row.summary}`)
      // An editor cannot sign off medical content.
      await expect(page.getByRole('button', { name: 'Mark reviewed by doctor' })).toHaveCount(0)

      await page.goto('/en/conditions/acne')
      await expect(page.getByText(marker, { exact: false }).first()).toBeVisible()
    } finally {
      await save(row.summary)
    }
    // Raw SQL returns booleans as 0/1.
    const [after] = await sql<{ summary: string; needs_review: number }>(`select summary, needs_review from content_pages where id = ?`, [row.id])
    expect(after.summary).toBe(row.summary)
    expect(after.needs_review).toBe(1)
    await expect(async () => {
      await page.goto('/en/conditions/acne')
      await expect(page.getByText(marker, { exact: false })).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 30_000 })
  })
})
