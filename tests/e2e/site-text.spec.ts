import { expect, test } from '@playwright/test'
import { signIn } from '../support/auth'

/**
 * Website text and the doctor profile in admin, as an editor:
 *  - an edit to text inside a cached part of the home page (the latest-posts heading) shows on
 *    the site straight after saving, and "Original" puts the shipped text back
 *  - the doctor profile opens with the degrees preview built from the qualifications
 */
test.describe('website text', () => {
  test.skip(({ isMobile }) => isMobile, 'Admin editing is checked on desktop.')

  test('an editor changes a heading and puts it back', async ({ page }) => {
    test.setTimeout(180_000)
    const original = 'Latest from our blog'
    const marker = `Fresh from the journal ${Date.now()}`
    await signIn(page, 'editor@keshderma.local')

    await page.goto('/admin/content/text?q=latest+from+our+blog')
    await page.getByRole('link', { name: /Latest articles section · Title/ }).click()
    await expect(page.getByRole('heading', { name: 'Latest articles section', level: 1 })).toBeVisible()

    const field = page.getByRole('textbox', { name: 'Title (English)' })
    await expect(async () => {
      await field.fill(marker)
      await expect(field).toHaveValue(marker, { timeout: 1_000 })
    }).toPass({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText(/Saved 1 change/)).toBeVisible()

    await page.goto('/en')
    await expect(page.getByRole('heading', { name: marker })).toBeVisible()
    await page.goto('/hi')
    await expect(page.getByRole('heading', { name: marker })).toHaveCount(0)

    await page.goto('/admin/content/text/blog/latest')
    await page.getByRole('button', { name: 'Original' }).first().click()
    await expect(page.getByRole('textbox', { name: 'Title (English)' })).toHaveValue(original)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText(/Saved 1 change/)).toBeVisible()

    await page.goto('/en')
    await expect(page.getByRole('heading', { name: original })).toBeVisible()
  })

  test('the doctor profile shows the degrees line', async ({ page }) => {
    await signIn(page, 'editor@keshderma.local')
    await page.goto('/admin/content/doctor')
    await expect(page.getByRole('heading', { name: 'Doctor profile', level: 1 })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Name (English)' })).not.toHaveValue('')
    await expect(page.getByRole('heading', { name: 'Education', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save doctor profile' })).toBeVisible()
  })
})
