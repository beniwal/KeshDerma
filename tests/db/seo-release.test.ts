/**
 * The search engine content release (src/lib/db/seed/releases/2026-12-seo.json), against a
 * throwaway database seeded with the starter content:
 *  - new pages and posts pass the editors' validation; titles fit a search result once "{city}" is
 *    filled in and " | KeshDerma Clinic" is added; English copy makes no cure claims
 *  - every SEO field update starts from the text the earlier releases left
 *  - applying it updates SEO fields, adds paragraphs, FAQs, pages and posts once, and keeps staff edits
 */
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { blog_categories, blog_post_categories, blog_posts, content_pages, settings } from '@/lib/db/schema'
import { RELEASES, applyContentReleases } from '@/lib/db/seed/releases'
import { contentBodySchema, pageFieldsSchema } from '@/components/content/schema'
import { SLUG_PATTERN } from '@/lib/blog/content'
import { DESCRIPTION_MAX, withCity } from '@/lib/seo/metadata'
import { createTestDb } from '../support/db'
import enPages from '@/messages/en/pages.json'
import hiPages from '@/messages/hi/pages.json'

const release = RELEASES.find((r) => r.id === '2026-12-seo')!
const earlier = RELEASES.filter((r) => r !== release)
const SUFFIX = ' | KeshDerma Clinic'.length
const place = (type: string | undefined, locale: string) => (type === 'treatment' ? (locale === 'hi' ? 'नई दिल्ली' : 'New Delhi') : null)
// Honest lines such as "there is no cure" or "results are not guaranteed" are fine; promises are not.
const NO_CLAIMS = /\b(guaranteed? (cure|results?)|permanent(ly)? cured?|100% (cure|results?|safe)|miracle|no side effects?|will cure|cures? (it|your))\b/i

// Two databases with the earlier releases applied: one only read, one the release is applied to.
const beforeRelease = await createTestDb()
await applyContentReleases(beforeRelease, earlier)
const db = await createTestDb()
await applyContentReleases(db, earlier)

describe('SEO release content', () => {
  it('has updates, additions, pages and posts', () => {
    expect(release.fieldUpdates?.length).toBeGreaterThan(100)
    expect(release.bodyAdditions?.length).toBeGreaterThan(0)
    expect(release.newPages?.map((p) => p.slug).sort()).toEqual(['hair-loss-in-women', 'male-pattern-baldness', 'ringworm', 'vitiligo'])
    expect(release.newPosts?.length).toBe(12)
  })

  for (const u of release.fieldUpdates ?? []) {
    if (u.field !== 'seo_title' && u.field !== 'seo_description') continue
    it(`${u.table} ${u.slug} (${u.locale}) ${u.field} fits a search result`, () => {
      const text = withCity(u.to, place(u.type, u.locale))
      expect(text).not.toContain('{city}')
      if (u.field === 'seo_title') expect(text.length + SUFFIX, text).toBeLessThanOrEqual(66)
      else expect(text.length, text).toBeLessThanOrEqual(DESCRIPTION_MAX)
    })
  }

  for (const page of release.newPages ?? []) {
    for (const locale of ['en', 'hi'] as const) {
      it(`new page ${page.slug} (${locale}) is valid`, () => {
        const copy = page[locale]
        const fields = pageFieldsSchema.safeParse({
          type: 'condition', slug: page.slug, locale, brand: page.brand, title: copy.title, headline: copy.headline, summary: copy.summary,
          icon: page.icon, hero_image: '', related_slugs: page.related_slugs, seo_title: copy.seo_title, seo_description: copy.seo_description,
          seo_keywords: copy.seo_keywords, sort: page.sort,
        })
        expect(fields.error?.issues ?? []).toEqual([])
        expect(contentBodySchema.safeParse(copy.body).error?.issues ?? []).toEqual([])
        expect(withCity(copy.seo_title, null).length + SUFFIX).toBeLessThanOrEqual(66)
        expect(withCity(copy.seo_description, null).length).toBeLessThanOrEqual(DESCRIPTION_MAX)
        if (locale === 'en') {
          expect(JSON.stringify(copy)).not.toMatch(NO_CLAIMS)
          expect(JSON.stringify(copy)).toMatch(/Results vary from person to person/)
        }
      })
    }
  }

  for (const post of release.newPosts ?? []) {
    it(`new post ${post.slug} (${post.locale}) is complete`, () => {
      expect(post.slug).toMatch(SLUG_PATTERN)
      expect(post.content_html).toContain('<h2')
      expect(post.content_text.length).toBeGreaterThan(3000)
      expect(post.seo_title.length + SUFFIX).toBeLessThanOrEqual(66)
      expect(post.seo_description.length).toBeLessThanOrEqual(DESCRIPTION_MAX)
      expect(post.categories.length).toBeGreaterThan(0)
      // Internal links point at the post's own language.
      for (const [, href] of post.content_html.matchAll(/href="([^"]+)"/g)) if (href.startsWith('/')) expect(href, href).toMatch(new RegExp(`^/${post.locale}/`))
      if (post.locale === 'en') {
        expect(post.content_text).not.toMatch(NO_CLAIMS)
        expect(post.content_text).toMatch(/Results vary from person to person/)
      }
    })
  }

  it('gives every page its own title, distinct from the hub pages (no two pages compete for one search)', () => {
    for (const locale of ['en', 'hi'] as const) {
      const hubs = locale === 'en' ? enPages : hiPages
      const titles = [
        ...(release.fieldUpdates ?? []).filter((u) => u.field === 'seo_title' && u.locale === locale).map((u) => withCity(u.to, place(u.type, locale))),
        ...(release.newPages ?? []).map((p) => withCity(p[locale].seo_title, null)),
        hubs.hair.meta.title,
        hubs.skin.meta.title,
      ].map((t) => t.toLowerCase())
      const dupes = titles.filter((t, i) => titles.indexOf(t) !== i)
      expect(dupes, locale).toEqual([])
    }
  })

  it('starts every SEO update from the text the earlier releases left', async () => {
    for (const u of release.fieldUpdates ?? []) {
      const [row] =
        u.table === 'content_pages'
          ? await beforeRelease.select().from(content_pages).where(and(eq(content_pages.type, u.type!), eq(content_pages.slug, u.slug), eq(content_pages.locale, u.locale)))
          : await beforeRelease.select().from(blog_posts).where(and(eq(blog_posts.slug, u.slug), eq(blog_posts.locale, u.locale)))
      expect(row, `${u.slug}/${u.locale}`).toBeTruthy()
      expect((row as Record<string, unknown>)[u.field] ?? null, `${u.slug}/${u.locale} ${u.field}`).toEqual(u.from)
    }
  })
})

describe('applying the SEO release', () => {
  const page = async (slug: string, locale: 'en' | 'hi' = 'en') =>
    (await db.select().from(content_pages).where(and(eq(content_pages.slug, slug), eq(content_pages.locale, locale))))[0]!

  it('updates SEO fields once, adds content once and keeps staff edits', async () => {
    // A staff edit made before the release reaches the site.
    await db.update(content_pages).set({ seo_title: 'Acne care by our doctor' }).where(and(eq(content_pages.slug, 'acne'), eq(content_pages.locale, 'en')))
    const wartsFaqs = ((await page('warts')).body as { faqs: unknown[] }).faqs.length

    expect(await applyContentReleases(db)).toEqual([release.id])
    expect(await applyContentReleases(db)).toEqual([])

    expect((await page('acne')).seo_title).toBe('Acne care by our doctor')
    expect((await page('acne')).seo_keywords).toBeTruthy()
    const hairFall = release.fieldUpdates!.find((u) => u.slug === 'hair-fall' && u.locale === 'en' && u.field === 'seo_title')!
    expect((await page('hair-fall')).seo_title).toBe(hairFall.to)

    const added = release.bodyAdditions!.find((b) => b.slug === 'warts' && b.locale === 'en')
    if (added?.faqs?.length) expect(((await page('warts')).body as { faqs: unknown[] }).faqs.length).toBe(wartsFaqs + added.faqs.length)

    for (const slug of ['vitiligo', 'ringworm', 'hair-loss-in-women', 'male-pattern-baldness']) {
      expect((await db.select().from(content_pages).where(eq(content_pages.slug, slug))).map((r) => r.locale).sort()).toEqual(['en', 'hi'])
    }

    const posts = await db.select().from(blog_posts).where(eq(blog_posts.slug, 'ayurvedic-diet-for-hair-fall'))
    expect(posts.map((p) => p.locale).sort()).toEqual(['en', 'hi'])
    for (const p of posts) {
      expect([p.status, p.reviewed_by]).toEqual(['published', null])
      expect(Date.parse(p.published_at!)).toBeLessThanOrEqual(Date.now())
      expect(p.author_id).toBeTruthy()
      const cats = await db
        .select({ slug: blog_categories.slug })
        .from(blog_post_categories)
        .innerJoin(blog_categories, eq(blog_categories.id, blog_post_categories.category_id))
        .where(eq(blog_post_categories.post_id, p.id))
      expect(cats.map((c) => c.slug).sort()).toEqual(['diet-nutrition', 'hair-care'])
    }

    expect((await db.select().from(settings).where(eq(settings.key, 'content_releases')))[0]?.value).toContain(release.id)
  })
})
