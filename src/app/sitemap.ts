import type { MetadataRoute } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { localeLabels, locales, type Locale } from '@/i18n/config'
import { localizedUrl } from '@/lib/seo/metadata'
import { db, content_pages } from '@/lib/db'
import { TAGS } from '@/lib/cache-tags'
import { contentPath } from '@/lib/data/content'
import { getBlogSitemap } from '@/lib/data/blog'
import { getPrimaryDoctor } from '@/lib/data/clinic'
import { SITE_URL } from '@/config/site'

/** Public routes that exist in both languages (paths without the locale prefix). */
const STATIC_ROUTES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'] }[] = [
  { path: '/', priority: 1, changeFrequency: 'weekly' },
  { path: '/about', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/doctor', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/hair-care', priority: 0.9, changeFrequency: 'monthly' },
  { path: '/skin-care', priority: 0.9, changeFrequency: 'monthly' },
  { path: '/conditions', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/treatments', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/hair-skin-tests', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/results', priority: 0.7, changeFrequency: 'weekly' },
  { path: '/testimonials', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/gallery', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.8, changeFrequency: 'yearly' },
  { path: '/book', priority: 0.9, changeFrequency: 'monthly' },
  { path: '/blog', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/privacy', priority: 0.2, changeFrequency: 'yearly' },
  { path: '/terms', priority: 0.2, changeFrequency: 'yearly' },
  { path: '/refund-policy', priority: 0.2, changeFrequency: 'yearly' },
  { path: '/medical-disclaimer', priority: 0.2, changeFrequency: 'yearly' },
]

/** Absolute URL for an image stored as a site path (/uploads/…, /images/…). */
function imageUrl(src: string | null | undefined): string[] | undefined {
  if (!src) return undefined
  try {
    return [new URL(src, SITE_URL).href]
  } catch {
    return undefined
  }
}

/** hreflang alternates (en-IN, hi-IN, x-default) for the locales a page exists in. */
function languages(path: string, available: readonly Locale[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of available) out[localeLabels[l].intl] = localizedUrl(l, path)
  if (available.includes('en')) out['x-default'] = localizedUrl('en', path)
  return out
}

function entries(
  path: string,
  available: readonly Locale[],
  lastModified: string | Date,
  extra: Pick<MetadataRoute.Sitemap[number], 'priority' | 'changeFrequency' | 'images'> = {},
): MetadataRoute.Sitemap {
  const alternates = { languages: languages(path, available) }
  return available.map((l) => ({ url: localizedUrl(l, path), lastModified, alternates, ...extra }))
}

/** Published condition / treatment / service pages with the locales they exist in. */
async function getContentSitemap(): Promise<{ path: string; locales: Locale[]; lastModified: string; image: string | null }[]> {
  'use cache'
  cacheLife('hours')
  cacheTag(TAGS.contentPages)
  const rows = db
    .select({
      type: content_pages.type,
      slug: content_pages.slug,
      locale: content_pages.locale,
      updated_at: content_pages.updated_at,
      hero_image: content_pages.hero_image,
    })
    .from(content_pages)
    .where(eq(content_pages.status, 'published'))
    .all()
  const byPath = new Map<string, { path: string; locales: Locale[]; lastModified: string; image: string | null }>()
  for (const row of rows) {
    if (!(locales as readonly string[]).includes(row.locale)) continue
    const path = contentPath(row.type, row.slug)
    const entry = byPath.get(path) ?? { path, locales: [], lastModified: row.updated_at, image: null }
    entry.locales.push(row.locale as Locale)
    entry.image ??= row.hero_image || null
    if (row.updated_at > entry.lastModified) entry.lastModified = row.updated_at
    byPath.set(path, entry)
  }
  return [...byPath.values()]
}

/** A stable "site last changed" stamp for static routes: the newest content edit, else now (cached). */
async function siteStamp(): Promise<string> {
  'use cache'
  cacheLife('days')
  return new Date().toISOString()
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pages, blog, stamp, doctor] = await Promise.all([getContentSitemap(), getBlogSitemap(), siteStamp(), getPrimaryDoctor()])
  const newest = [blog.lastModified, ...pages.map((p) => p.lastModified)].filter((v): v is string => Boolean(v)).sort().at(-1) ?? stamp

  return [
    ...STATIC_ROUTES.flatMap((r) =>
      entries(r.path, locales, r.path === '/blog' && blog.lastModified ? blog.lastModified : newest, {
        priority: r.priority,
        changeFrequency: r.changeFrequency,
        ...(r.path === '/doctor' ? { images: imageUrl(doctor?.photo_url) } : {}),
      }),
    ),
    ...pages.flatMap((p) => entries(p.path, p.locales, p.lastModified, { priority: 0.8, changeFrequency: 'monthly', images: imageUrl(p.image) })),
    ...blog.categories.flatMap((c) => entries(`/blog/category/${c.slug}`, locales, c.lastModified, { priority: 0.5, changeFrequency: 'weekly' })),
    ...blog.posts.flatMap((p) =>
      entries(`/blog/${p.slug}`, p.locales, p.lastModified, {
        priority: 0.7,
        changeFrequency: 'monthly',
        // A post without a cover is shared with its generated Open Graph card.
        images: imageUrl(p.image) ?? [`${SITE_URL}/${p.locales[0] ?? 'en'}/blog/${p.slug}/opengraph-image`],
      }),
    ),
  ]
}
