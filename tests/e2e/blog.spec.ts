import { test, expect, type Page } from '@playwright/test'
import { signIn, sql } from '../support/auth'

const CRON_SECRET = process.env.CRON_SECRET ?? 'local-dev-cron-secret'

async function jsonLd(page: Page): Promise<Record<string, unknown>[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  return blocks.flatMap((b) => {
    const parsed = JSON.parse(b) as Record<string, unknown> | Record<string, unknown>[]
    return Array.isArray(parsed) ? parsed : [parsed]
  })
}

test.describe('public blog', () => {
  test('English and Hindi lists render with categories and cards', async ({ page }) => {
    await page.goto('/en/blog')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notes on hair, skin & Ayurveda')
    const chips = page.getByRole('navigation', { name: 'Blog categories' })
    await expect(chips.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page')
    await expect(chips.getByRole('link', { name: 'Skin Care' })).toHaveAttribute('href', '/en/blog/category/skin-care')
    await expect(page.getByText('Latest article')).toBeVisible()
    // Page 1: featured article + one row; older posts are on /blog/page/2.
    expect(await page.locator('main article').count()).toBe(4)
    await expect(page.getByRole('navigation', { name: 'Blog pages' }).getByRole('link', { name: 'Older articles' })).toHaveAttribute('href', '/en/blog/page/2')

    await page.goto('/hi/blog')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('बाल, त्वचा और आयुर्वेद पर लेख')
    // Hindi posts first, then English-only posts marked "English".
    await expect(page.locator('main article').first().getByText('English', { exact: true })).toHaveCount(0)
    // Ten Hindi posts fill pages 1–2; the English-only ones follow on page 3.
    await page.goto('/hi/blog/page/3')
    await expect(page.locator('main article', { hasText: 'How to Choose a Hair Oil' }).getByText('English', { exact: true })).toBeVisible()
  })

  test('category chips navigate to a filtered category page', async ({ page }) => {
    await page.goto('/en/blog')
    const chips = page.getByRole('navigation', { name: 'Blog categories' })
    await chips.getByRole('link', { name: 'Skin Care' }).click()
    await expect(page).toHaveURL(/\/en\/blog\/category\/skin-care$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Skin Care')
    await expect(page.getByRole('navigation', { name: 'Blog categories' }).getByRole('link', { name: 'Skin Care' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: /Melasma: Sun, Hormones/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /How to Choose a Hair Oil/ })).toHaveCount(0)

    await page.getByRole('navigation', { name: 'Blog categories' }).getByRole('link', { name: 'All' }).click()
    await expect(page).toHaveURL(/\/en\/blog$/)
  })

  test('post page: author, review, TOC, FAQ, disclaimer and structured data', async ({ page }) => {
    await page.goto('/en/blog/hair-fall-in-monsoon-ayurvedic-guide')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Hair Fall in Monsoon/)
    await expect(page.getByText(/Medically reviewed by Dr\. Devendra Singh on/)).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Reading progress' })).toBeAttached()
    await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible()
    await expect(page.locator('#disclaimer')).toContainText('Medical disclaimer')
    await expect(page.locator('#author')).toContainText('Dr. Devendra')
    await expect(page.getByRole('link', { name: 'Book a consultation' }).last()).toHaveAttribute('href', '/en/book?service=hair-consultation')
    await expect(page.getByRole('link', { name: 'Share on WhatsApp' }).first()).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/)

    const ld = await jsonLd(page)
    const posting = ld.find((d) => d['@type'] === 'BlogPosting')
    expect(posting).toBeTruthy()
    expect(posting?.headline).toMatch(/Hair Fall in Monsoon/)
    expect(posting?.inLanguage).toBe('en-IN')
    expect(ld.some((d) => d['@type'] === 'FAQPage')).toBe(true)
    expect(ld.some((d) => d['@type'] === 'BreadcrumbList')).toBe(true)

    // hreflang only for the languages this post exists in (it has a Hindi version). When the page's data
    // isn't cached yet, Next streams the metadata and the browser briefly holds a second, identical copy.
    await expect(page.locator('link[rel="alternate"][hreflang="hi-IN"]').first()).toHaveAttribute('href', /\/hi\/blog\/hair-fall-in-monsoon-ayurvedic-guide$/)
  })

  test('Hindi URL of an English-only post shows a notice and canonicalises to English', async ({ page }) => {
    await page.goto('/hi/blog/how-to-choose-a-hair-oil')
    await expect(page.getByRole('note')).toContainText('अभी हिन्दी में उपलब्ध नहीं है')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/blog\/how-to-choose-a-hair-oil$/)
    await expect(page.locator('link[rel="alternate"][hreflang="hi-IN"]')).toHaveCount(0)
  })

  test('search finds posts', async ({ page }) => {
    await page.goto('/en/blog')
    await page.getByRole('searchbox', { name: 'Search articles' }).fill('psoriasis')
    await page.getByRole('button', { name: 'Search' }).click()
    await expect(page).toHaveURL(/\/en\/blog\/search\?q=psoriasis/)
    await expect(page.getByRole('link', { name: /Dandruff or Scalp Psoriasis/ })).toBeVisible()
  })

  test('unknown post shows the not-found page', async ({ page }) => {
    await page.goto('/en/blog/this-post-does-not-exist')
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached()
  })
})

test.describe('blog without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('pagination and category links work as plain links', async ({ page }) => {
    await page.goto('/en/blog')
    await page.getByRole('navigation', { name: 'Blog pages' }).getByRole('link', { name: 'Older articles' }).click()
    await expect(page).toHaveURL(/\/en\/blog\/page\/2$/)
    expect(await page.locator('main article').count()).toBeGreaterThanOrEqual(1)
    await expect(page.getByRole('navigation', { name: 'Blog pages' }).getByRole('link', { name: 'Newer articles' })).toHaveAttribute('href', '/en/blog')
  })
})

test.describe('SEO files and cron', () => {
  test('sitemap lists posts with hreflang alternates; robots blocks admin and api', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text()
    expect(sitemap).toContain('/en/blog/hair-fall-in-monsoon-ayurvedic-guide</loc>')
    expect(sitemap).toMatch(/hreflang="hi-IN" href="[^"]*\/hi\/blog\/hair-fall-in-monsoon-ayurvedic-guide"/)
    expect(sitemap).toMatch(/hreflang="x-default" href="[^"]*\/en\/blog"/)
    expect(sitemap).toContain('/en/blog/category/skin-care</loc>')
    expect(sitemap).toContain('/hi/conditions/')
    expect(sitemap).toContain('/en/conditions/vitiligo</loc>')
    expect(sitemap).toContain('/en/blog/ayurvedic-diet-for-hair-fall</loc>')
    expect(sitemap).toMatch(/<image:loc>[^<]*opengraph-image<\/image:loc>/)
    expect(sitemap).not.toContain('/account/delete')

    const robots = await (await request.get('/robots.txt')).text()
    expect(robots).toContain('Disallow: /admin')
    expect(robots).toContain('Disallow: /api')
    // Patient pages send noindex, so crawlers must be allowed to fetch them to see it.
    expect(robots).not.toContain('/appointment/')
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/)

    const llms = await request.get('/llms.txt')
    expect(llms.headers()['content-type']).toContain('text/plain')
    expect(await llms.text()).toMatch(/^# KeshDerma Clinic[\s\S]*## Conditions[\s\S]*\/en\/conditions\/hair-fall/)

    // Crawlers read the streamed HTML: the category page's loading hero must not add a second h1.
    const categoryHtml = await (await request.get('/en/blog/category/skin-care')).text()
    expect(categoryHtml.match(/<h1[\s>]/g)).toHaveLength(1)

    const favicon = await request.get('/favicon.ico')
    expect(favicon.status()).toBe(200)

    const home = await request.get('/', { maxRedirects: 0, headers: { 'Accept-Language': 'hi-IN,hi;q=0.9' } })
    expect(home.status()).toBe(307)
    expect(home.headers()['location']).toMatch(/\/hi$/)
    expect(home.headers()['vary']).toContain('Accept-Language')

    const og = await request.get('/en/blog/hair-fall-in-monsoon-ayurvedic-guide/opengraph-image')
    expect(og.status()).toBe(200)
    expect(og.headers()['content-type']).toContain('image/png')
  })

  test('publish-scheduled cron requires the secret and publishes due posts', async ({ request }) => {
    expect((await request.post('/api/cron/publish-scheduled')).status()).toBe(401)
    expect((await request.post('/api/cron/publish-scheduled', { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401)

    const slug = `e2e-scheduled-${Date.now()}`
    await sql(
      `insert into blog_posts (slug, locale, title, content_html, content_text, status, published_at)
       values (?, 'en', 'E2E scheduled post', '<p>Scheduled</p>', 'Scheduled', 'scheduled', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 minute'))`,
      [slug],
    )
    try {
      const res = await request.post('/api/cron/publish-scheduled', { headers: { Authorization: `Bearer ${CRON_SECRET}` } })
      expect(res.status()).toBe(200)
      const body = (await res.json()) as { published: { slug: string }[] }
      expect(body.published.map((p) => p.slug)).toContain(slug)
      const [row] = await sql<{ status: string }>('select status from blog_posts where slug = ?', [slug])
      expect(row.status).toBe('published')
    } finally {
      await sql('delete from blog_posts where slug = ?', [slug])
    }
  })
})

test.describe('admin blog editor', () => {
  test('editor creates and publishes a post that appears on the blog, then deletes it', async ({ page }, testInfo) => {
    const title = `E2E Ayurvedic scalp care ${testInfo.project.name} ${Date.now()}`
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    try {
      await signIn(page, 'editor@keshderma.local')
      await page.goto('/admin/content/blog/new')
      await expect(page.getByRole('heading', { name: 'New blog post' })).toBeVisible()
      await page.locator('input[name="title"]').fill(title)
      await expect(page.locator('input[name="slug"]')).toHaveValue(slug)

      const body = page.getByRole('textbox', { name: 'Article body' })
      await body.click()
      await page.keyboard.type('A gentle routine for an itchy, oily scalp during the rains. Wash regularly with a mild cleanser and dry the scalp well before tying your hair.')
      await page.getByRole('button', { name: 'Section heading (H2)' }).click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.type('See the doctor if shedding is heavy or patchy.')

      await page.getByRole('checkbox', { name: 'Hair Care' }).check()
      await page.getByLabel('Topic tags').fill('hair-fall, dandruff')
      await page.getByRole('radio', { name: /Published/ }).check()
      await page.getByRole('button', { name: 'Create post' }).click()

      await page.waitForURL(/\/admin\/content\/blog\/[0-9a-f-]{36}\?created=1/)
      await expect(page.getByRole('status').first()).toContainText('Post created')

      // Public list shows it (newest post becomes the featured article).
      await page.goto('/en/blog')
      await expect(page.getByRole('link', { name: title })).toBeVisible()
      await page.goto(`/en/blog/${slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
      await expect(page.locator('#article-body h2').first()).toBeVisible()

      // Delete it from the editor.
      const [row] = await sql<{ id: string }>('select id from blog_posts where slug = ?', [slug])
      await page.goto(`/admin/content/blog/${row.id}`)
      page.once('dialog', (d) => d.accept())
      await page.getByRole('button', { name: 'Delete post' }).click()
      await page.waitForURL(/\/admin\/content\/blog\?deleted=1/)
      await page.goto('/en/blog')
      await expect(page.getByRole('link', { name: title })).toHaveCount(0)
    } finally {
      await sql('delete from blog_posts where slug = ?', [slug])
    }
  })
})
