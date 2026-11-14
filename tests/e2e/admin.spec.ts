import { test, expect } from '@playwright/test'
import { signIn, signInOwner, sql } from '../support/auth'

test.describe('admin access control', () => {
  test('signed-out visitors are sent to the login page', async ({ page }) => {
    await page.goto('/admin/appointments')
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fappointments/)
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  })

  test('wrong password is rejected with a generic message', async ({ page }) => {
    await page.goto('/admin/login')
    await page.fill('input[name=email]', 'reception@keshderma.local')
    await page.fill('input[name=password]', 'not-the-password')
    await page.click('button[type=submit]')
    await expect(page.getByRole('alert').filter({ hasText: 'Email or password is incorrect' })).toBeVisible()
  })

  test('owner must pass two-factor before reaching the dashboard', async ({ page }) => {
    await signInOwner(page)
    await page.goto('/admin/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  })

  test('reception cannot open settings', async ({ page }) => {
    await signIn(page, 'reception@keshderma.local')
    const res = await page.goto('/admin/settings')
    expect(res?.status()).toBe(403)
    await expect(page.getByText("You don't have access to this section")).toBeVisible()
  })

  test('editor sees only website sections in the menu and is blocked from enquiries', async ({ page, isMobile }) => {
    await signIn(page, 'editor@keshderma.local')
    // Editors have no dashboard permission: the page is a 403, but the shell and its menu still render.
    const dash = await page.goto('/admin')
    expect(dash?.status()).toBe(403)
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click()
    // Desktop: the sidebar. Phone: the slide-in menu (the sidebar is hidden).
    const nav = isMobile ? page.getByRole('navigation', { name: 'Admin' }).last() : page.getByRole('navigation', { name: 'Admin' }).first()
    await expect(nav.getByRole('link', { name: 'Blog' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Appointments' })).toHaveCount(0)
    const res = await page.goto('/admin/enquiries')
    expect(res?.status()).toBe(403)
  })
})

test.describe('owner settings', () => {
  test('changing the WhatsApp message updates the public site and is audited', async ({ page }) => {
    const marker = `E2E check ${Date.now()}`
    // Raw SQL returns JSON columns as text.
    const [before] = await sql<{ value: string }>("select value from settings where key = 'site'")
    try {
      await signInOwner(page)
      await page.goto('/admin/settings/site')
      await page.fill('textarea[name=wa_en]', marker)
      await page.getByRole('button', { name: 'Save website settings' }).click()
      await expect(page.getByRole('status')).toContainText('Website settings saved')

      await page.goto('/en')
      const wa = page.locator('footer a[href*="wa.me"]').first()
      await expect(wa).toHaveAttribute('href', new RegExp(encodeURIComponent(marker).replace(/%20/g, '(%20|\\+)')))

      const audit = await sql<{ action: string }>("select action from audit_log where entity = 'settings' and entity_id = 'site' order by id desc limit 1")
      expect(audit[0]?.action).toBe('settings.update')
    } finally {
      // Restore through the admin form so the public cache is refreshed too.
      const original = (JSON.parse(before.value) as { whatsappMessage: { en: string } }).whatsappMessage.en
      await page.goto('/admin/settings/site')
      await page.fill('textarea[name=wa_en]', original)
      await page.getByRole('button', { name: 'Save website settings' }).click()
      await expect(page.getByRole('status')).toContainText('Website settings saved')
    }
  })
})
