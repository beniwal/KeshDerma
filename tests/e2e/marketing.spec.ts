import { test, expect, type Page } from '@playwright/test'
import { signIn, sql } from '../support/auth'

async function clinicContacts(): Promise<{ phone: string; whatsapp: string; mapUrl: string }> {
  const [row] = await sql<{ phone: string; whatsapp: string; map_url: string }>(
    "select json_unquote(json_extract(value, '$.phone')) as phone, json_unquote(json_extract(value, '$.whatsapp')) as whatsapp, json_unquote(json_extract(value, '$.mapUrl')) as map_url from settings where `key` = 'clinic'",
  )
  return { phone: row.phone, whatsapp: row.whatsapp, mapUrl: row.map_url }
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

test.describe('marketing site', () => {
  test('home page renders in English and Hindi with structured data', async ({ page }) => {
    await page.goto('/en')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toContainText('Healthy hair')
    await expect(page.getByRole('heading', { name: 'Ways to consult the doctor' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible()
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n')
    expect(ld).toContain('MedicalClinic')
    expect(ld).toContain('FAQPage')
    expect(ld).toContain('"@type":"WebSite"')
    expect(ld).toContain('"@type":["Person","Physician"]')
    await expect(page).toHaveTitle(/^Online Ayurvedic Hair & Skin Doctor \| KeshDerma Clinic$/)
    await expect(page.locator('meta[name="keywords"]')).toHaveAttribute('content', /online ayurvedic doctor/)
    await expectNoHorizontalScroll(page)

    await page.goto('/hi')
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
    await expect(page.locator('main h1')).toContainText('स्वस्थ बाल')
    await expect(page.getByRole('heading', { name: 'अक्सर पूछे जाने वाले सवाल' })).toBeVisible()
    await expectNoHorizontalScroll(page)
  })

  test('pages carry keywords, hreflang and page-type structured data', async ({ page }) => {
    await page.goto('/en/book')
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute('href', /\/en\/book$/)
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Book an Online Ayurvedic Consultation')
    await expect(page.locator('meta[name="keywords"]')).toHaveAttribute('content', /book ayurvedic consultation online/)

    await page.goto('/en/doctor')
    const doctorLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n')
    expect(doctorLd).toContain('"@type":"ProfilePage"')
    await expect(page).toHaveTitle(/^Dr\. Devendra Singh – Ayurvedic Skin & Hair Doctor Online$/)

    await page.goto('/en/hair-care')
    const hairLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n')
    expect(hairLd).toContain('"@type":"MedicalWebPage"')
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /^Ayurvedic hair and scalp treatment/)
  })

  test('language toggle keeps the reader on the same page', async ({ page }) => {
    await page.goto('/en/hair-care')
    // The inactive option is the switch (during the swap both headers can briefly be in the DOM).
    const toHindi = page.locator('header a[hreflang="hi-IN"]:not([aria-current])')
    // Before hydration the toggle links to the Hindi home page; wait for the page-aware link.
    await expect(toHindi).toHaveAttribute('href', '/hi/hair-care')
    await toHindi.click()
    await expect(page).toHaveURL(/\/hi\/hair-care$/, { timeout: 30_000 })
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')

    const toEnglish = page.locator('header a[hreflang="en-IN"]:not([aria-current])')
    await expect(toEnglish).toHaveAttribute('href', '/en/hair-care')
    await toEnglish.click()
    await expect(page).toHaveURL(/\/en\/hair-care$/, { timeout: 30_000 })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })

  test('call-back form shows localized validation errors', async ({ page }) => {
    await page.goto('/hi')
    const form = page.locator('form').filter({ has: page.locator('input[name=phone]') })
    await form.getByRole('button', { name: 'कॉल बैक का अनुरोध करें' }).click()
    await expect(form.getByRole('alert')).toContainText('कृपया चिह्नित फ़ील्ड जाँचें।')
    await expect(form.getByText('यह जानकारी आवश्यक है').first()).toBeVisible()
    // The first invalid field receives focus.
    await expect(form.locator('input[name=name]')).toBeFocused()
  })

  test('enquiry form submits, alerts reception and appears in the admin inbox', async ({ page }, testInfo) => {
    // One real submission per run keeps within the public form rate limit.
    test.skip(testInfo.project.name !== 'desktop', 'Submitted once, from the desktop project')
    const name = `E2E Marketing ${Date.now()}`
    try {
      await page.goto('/en/contact')
      const form = page.locator('form').filter({ has: page.locator('input[name=phone]') })
      await form.getByLabel('Full name').fill(name)
      await form.getByLabel('Mobile number').fill('98765 43210')
      await form.getByLabel('What would you like help with?').selectOption('skin')
      await form.getByLabel('Preferred time to call').selectOption('evening')
      await form.getByLabel('Message (optional)').fill('Testing the contact form.')
      await form.getByRole('checkbox').check()
      await form.getByRole('button', { name: 'Send message' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Thank you' })).toBeVisible()

      const rows = await sql('select phone, concern, preferred_time, source_page, locale, consent, status from enquiries where name = ?', [name])
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        phone: '+919876543210',
        concern: 'skin',
        preferred_time: 'evening',
        source_page: '/contact',
        locale: 'en',
        consent: 1, // raw SQL returns booleans as 0/1
        status: 'new',
      })
      // The front-desk WhatsApp alert is logged (as "skipped" without API keys).
      await expect
        .poll(async () => {
          const [r] = await sql<{ n: number }>(
            "select count(*) as n from notification_log where template = 'staff_alert' and payload like ?",
            [`%${name}%`],
          )
          return r.n
        })
        .toBeGreaterThan(0)

      await signIn(page, 'reception@keshderma.local')
      await page.goto('/admin/enquiries')
      await expect(page.getByText(name)).toBeVisible()
    } finally {
      await sql("delete from notification_log where template = 'staff_alert' and payload like ?", [`%${name}%`])
      await sql('delete from enquiries where name = ?', [name])
    }
  })

  test('floating WhatsApp and Call links point at the clinic', async ({ page }, testInfo) => {
    const clinic = await clinicContacts()
    await page.goto('/en/skin-care')
    const call = page.locator('a[aria-label="Call the clinic"]:visible')
    const whatsapp = page.locator('a[aria-label="Chat with the clinic on WhatsApp"]:visible')
    await expect(call).toHaveCount(1)
    await expect(whatsapp).toHaveCount(1)
    await expect(call).toHaveAttribute('href', `tel:${clinic.phone}`)
    await expect(whatsapp).toHaveAttribute('href', new RegExp(`^https://wa\\.me/${clinic.whatsapp.replace('+', '')}\\?text=`))
    await expect(whatsapp).toHaveAttribute('target', '_blank')

    if (testInfo.project.name === 'mobile') {
      // Phones get the fixed bottom bar with Call · WhatsApp · Book.
      const bar = page.locator('div.fixed.bottom-0').filter({ has: call })
      await expect(bar).toBeVisible()
      await expect(bar.getByRole('link', { name: 'Book' })).toHaveAttribute('href', '/en/book')
    } else {
      await expect(page.locator('div.fixed.bottom-0.md\\:hidden')).toBeHidden()
    }
  })

  test('contact page shows where treatment and medicines are, not a clinic map', async ({ page }) => {
    // The practice is online only: no clinic address or map, but the partner centre and the
    // medicine stockist, each with a maps link.
    await page.goto('/en/contact')
    await expect(page.locator('iframe[src*="google.com/maps"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Show map/ })).toHaveCount(0)
    await expect(page.getByText('Vrikshakalpa Ayurveda & Panchkarma Center')).toBeVisible()
    await expect(page.getByText('Shri Radha Govind Kerala Ayurvedic')).toBeVisible()
    await expect(page.getByRole('link', { name: /Open in Maps/ })).toHaveCount(2)
    await expect(page.getByRole('link', { name: /Call \+91 96676 08007/ })).toHaveAttribute('href', 'tel:+919667608007')
  })

  test('care, doctor, tests, gallery and legal pages render in both languages', async ({ page }) => {
    test.setTimeout(180_000)
    const paths = ['/hair-care', '/skin-care', '/about', '/doctor', '/hair-skin-tests', '/gallery', '/contact', '/privacy', '/terms', '/refund-policy', '/medical-disclaimer']
    for (const locale of ['en', 'hi']) {
      for (const path of paths) {
        const res = await page.goto(`/${locale}${path}`)
        expect(res?.status(), `${locale}${path}`).toBe(200)
        await expect(page.locator('main h1')).toHaveCount(1)
        await expect(page.locator('main nav ol li').first()).toBeVisible()
        await expectNoHorizontalScroll(page)
      }
    }
  })

  test('booking links preselect the right consultation', async ({ page }) => {
    await page.goto('/en/hair-skin-tests')
    await expect(page.locator('main a[href="/en/book?service=hair-analysis"]').first()).toBeVisible()
    await expect(page.locator('main a[href="/en/book?service=prakriti-analysis"]').first()).toBeVisible()
    await page.goto('/hi/skin-care')
    await expect(page.locator('main a[href="/hi/book?service=skin-consultation"]').first()).toBeVisible()
  })
})
