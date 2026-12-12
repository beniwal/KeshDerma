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
    const [before] = await sql<{ value: string }>("select value from settings where `key` = 'site'")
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

  test('email settings are saved from admin with the password encrypted, never shown or audited', async ({ page }) => {
    const [before] = await sql<{ value: string; updated_by: string | null; updated_at: string }>("select value, updated_by, updated_at from settings where `key` = 'email'")
    const password = `e2e-pass-${Date.now()}`
    try {
      await signInOwner(page)
      await page.goto('/admin/settings/email')
      await page.fill('input[name=host]', 'smtp.e2e.invalid')
      await page.fill('input[name=port]', '587')
      await page.fill('input[name=user]', 'e2e@keshderma.local')
      await page.fill('input[name=password]', password)
      await page.fill('input[name=fromAddress]', '')
      await page.fill('input[name=receptionEmail]', 'desk@keshderma.local')
      await page.getByRole('button', { name: 'Save email settings' }).click()
      await expect(page.getByRole('status')).toContainText('Email settings saved')

      const [row] = await sql<{ value: string }>("select value from settings where `key` = 'email'")
      const saved = JSON.parse(row.value) as { host: string; user: string; password: string; receptionEmail: string }
      expect(saved).toMatchObject({ host: 'smtp.e2e.invalid', user: 'e2e@keshderma.local', receptionEmail: 'desk@keshderma.local' })
      expect(saved.password).toMatch(/^v1\./)
      expect(row.value).not.toContain(password)

      const [audit] = await sql<{ after: string }>("select after from audit_log where entity = 'settings' and entity_id = 'email' order by id desc limit 1")
      expect(audit.after).not.toContain(password)
      expect(audit.after).not.toContain(saved.password)

      // The page never sends the password back; an empty field keeps it.
      await page.reload()
      await expect(page.locator('input[name=password]')).toHaveValue('')
      expect(await page.content()).not.toContain(password)
      await page.getByRole('button', { name: 'Save email settings' }).click()
      await expect(page.getByRole('status')).toContainText('Email settings saved')
      const [kept] = await sql<{ value: string }>("select value from settings where `key` = 'email'")
      expect((JSON.parse(kept.value) as { password: string }).password).toBe(saved.password)
    } finally {
      if (before) await sql("update settings set value = ?, updated_by = ?, updated_at = ? where `key` = 'email'", [before.value, before.updated_by, before.updated_at])
      else await sql("delete from settings where `key` = 'email'")
    }
  })

  test('WhatsApp keys are saved from admin encrypted, never shown or audited', async ({ page }) => {
    const KEY = 'integration.whatsapp'
    const [before] = await sql<{ value: string; updated_by: string | null; updated_at: string }>('select value, updated_by, updated_at from settings where `key` = ?', [KEY])
    const token = `EAAG-e2e-${Date.now()}`
    try {
      await signInOwner(page)
      await page.goto('/admin/settings/integrations')
      await page.locator('a[href="/admin/settings/integrations/whatsapp"]').click()
      await expect(page).toHaveURL(/\/admin\/settings\/integrations\/whatsapp$/)
      await expect(page.getByText('/api/whatsapp/webhook').first()).toBeVisible()

      // Invalid input is rejected before anything is saved.
      await page.fill('input[name=phoneNumberId]', '+91 98765 43210')
      await page.getByRole('button', { name: 'Save WhatsApp settings' }).click()
      await expect(page.getByText('The phone number ID is a long number')).toBeVisible()

      await page.fill('input[name=token]', token)
      await page.fill('input[name=phoneNumberId]', '123456789012345')
      await page.fill('input[name=verifyToken]', '')
      await page.fill('input[name=receptionNumber]', '98765 43210')
      await page.getByRole('button', { name: 'Save WhatsApp settings' }).click()
      await expect(page.getByRole('status')).toContainText('WhatsApp settings saved')

      const [row] = await sql<{ value: string }>('select value from settings where `key` = ?', [KEY])
      const saved = JSON.parse(row.value) as { token: string; phoneNumberId: string; verifyToken: string; receptionNumber: string }
      expect(saved).toMatchObject({ phoneNumberId: '123456789012345', receptionNumber: '+919876543210' })
      expect(saved.token).toMatch(/^v1\./)
      // An empty verify token gets a random one.
      expect(saved.verifyToken.length).toBeGreaterThan(16)
      expect(row.value).not.toContain(token)

      const [audit] = await sql<{ after: string }>("select after from audit_log where entity = 'settings' and entity_id = ? order by id desc limit 1", [KEY])
      expect(audit.after).not.toContain(token)
      expect(audit.after).not.toContain(saved.token)

      // The page never sends the token back; an empty field keeps it.
      await page.reload()
      await expect(page.locator('input[name=token]')).toHaveValue('')
      expect(await page.content()).not.toContain(token)
      await page.getByRole('button', { name: 'Save WhatsApp settings' }).click()
      await expect(page.getByRole('status')).toContainText('WhatsApp settings saved')
      const [kept] = await sql<{ value: string }>('select value from settings where `key` = ?', [KEY])
      expect((JSON.parse(kept.value) as { token: string }).token).toBe(saved.token)

      // The webhook handshake accepts the saved verify token and nothing else.
      const ok = await page.request.get(`/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${saved.verifyToken}&hub.challenge=e2e-challenge`)
      expect(ok.status()).toBe(200)
      expect(await ok.text()).toBe('e2e-challenge')
      expect((await page.request.get('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x')).status()).toBe(403)

      // The other integrations open from the same screen.
      await page.goto('/admin/settings/integrations/google')
      await expect(page.getByRole('button', { name: 'Check connection' })).toBeVisible()
      await page.goto('/admin/settings/integrations/turnstile')
      await expect(page.getByRole('button', { name: 'Save Turnstile settings' })).toBeVisible()
    } finally {
      if (before) await sql('update settings set value = ?, updated_by = ?, updated_at = ? where `key` = ?', [before.value, before.updated_by, before.updated_at, KEY])
      else await sql('delete from settings where `key` = ?', [KEY])
    }
  })
})
