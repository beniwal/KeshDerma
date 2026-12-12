import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm'
import { db, blog_categories, blog_posts } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { TAGS } from '@/lib/cache-tags'
import type { Locale } from '@/i18n/config'
import type { Row } from '@/lib/db/types'
import type { I18nText } from '@/lib/i18n-text'
import { cleanFaqs, parseToc, type Faq, type TocItem } from '@/lib/blog/content'
import { paginate, postBrand, type BlogBrand } from '@/lib/blog/listing'

export type { BlogBrand } from '@/lib/blog/listing'

type PostRow = Row<'blog_posts'>

export type BlogCategory = {
  id: string
  slug: string
  name: I18nText
  description: I18nText | null
  brand: BlogBrand
  sort: number
}

export type CategoryRef = Pick<BlogCategory, 'id' | 'slug' | 'name' | 'brand' | 'sort'>

/** Everything a post card, list or related-post block needs (no body). */
export type PostCard = {
  id: string
  slug: string
  locale: Locale
  translationGroup: string
  title: string
  excerpt: string | null
  coverImage: string | null
  coverAlt: string | null
  publishedAt: string
  updatedAt: string
  readingMinutes: number
  tags: string[]
  /** Ordered by category sort; the first one is the post's primary category. */
  categories: CategoryRef[]
  brand: BlogBrand
}

export type BlogPost = PostCard & {
  contentHtml: string
  toc: TocItem[]
  faqs: Faq[]
  authorId: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string | null
}

const CARD_COLUMNS = {
  id: true,
  slug: true,
  locale: true,
  translation_group: true,
  title: true,
  excerpt: true,
  cover_image: true,
  cover_alt: true,
  published_at: true,
  updated_at: true,
  reading_minutes: true,
  tags: true,
} as const

const CARD_WITH = {
  blog_post_categories: { columns: {}, with: { category: { columns: { id: true, slug: true, name: true, brand: true, sort: true } } } },
} as const

// The public site only ever reads published posts (and, through them, their category links).
const published = eq(blog_posts.status, 'published')

type CardRow = Pick<
  PostRow,
  | 'id'
  | 'slug'
  | 'locale'
  | 'translation_group'
  | 'title'
  | 'excerpt'
  | 'cover_image'
  | 'cover_alt'
  | 'published_at'
  | 'updated_at'
  | 'reading_minutes'
  | 'tags'
> & { blog_post_categories: { category: CategoryRef | null }[] | null }

function toCard(row: CardRow): PostCard {
  const categories = (row.blog_post_categories ?? [])
    .map((pc) => pc.category)
    .filter((c): c is CategoryRef => Boolean(c))
    .sort((a, b) => a.sort - b.sort || a.slug.localeCompare(b.slug))
  return {
    id: row.id,
    slug: row.slug,
    locale: row.locale as Locale,
    translationGroup: row.translation_group,
    title: row.title,
    excerpt: row.excerpt,
    coverImage: row.cover_image,
    coverAlt: row.cover_alt,
    publishedAt: row.published_at ?? row.updated_at,
    updatedAt: row.updated_at,
    readingMinutes: row.reading_minutes,
    tags: row.tags ?? [],
    categories,
    brand: postBrand(categories),
  }
}

// ----------------------------------------------------------------------------- categories

/** All blog categories, ordered. */
export async function getBlogCategories(): Promise<BlogCategory[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blogCategories)
  return db
    .select({
      id: blog_categories.id,
      slug: blog_categories.slug,
      name: blog_categories.name,
      description: blog_categories.description,
      brand: blog_categories.brand,
      sort: blog_categories.sort,
    })
    .from(blog_categories)
    .orderBy(asc(blog_categories.sort), asc(blog_categories.slug))
    .all()
}

export async function getBlogCategory(slug: string): Promise<BlogCategory | null> {
  const all = await getBlogCategories()
  return all.find((c) => c.slug === slug) ?? null
}

// ----------------------------------------------------------------------------- lists

/** Every published post card (all locales), newest first. The base for lists, related posts and topics. */
async function getAllPublishedCards(): Promise<PostCard[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blog, TAGS.blogCategories)
  const rows = await db.query.blog_posts.findMany({
    columns: CARD_COLUMNS,
    with: CARD_WITH,
    where: published,
    orderBy: [desc(blog_posts.published_at), asc(blog_posts.id)],
  })
  return rows.map(toCard)
}

/**
 * Published posts readable in a locale. English: English posts. Hindi: Hindi posts first, then
 * English posts that have no Hindi translation (cards show an "English" badge for those).
 */
export async function getPostCards(locale: Locale): Promise<PostCard[]> {
  const all = await getAllPublishedCards()
  const own = all.filter((p) => p.locale === locale)
  if (locale === 'en') return own
  const translated = new Set(own.map((p) => p.translationGroup))
  return [...own, ...all.filter((p) => p.locale === 'en' && !translated.has(p.translationGroup))]
}

export type PostPage = { posts: PostCard[]; featured: PostCard | null; page: number; pages: number; total: number }

/** One page of the blog list (page 1 has a featured post plus the grid). */
export async function listPosts(opts: { locale: Locale; category?: string; page?: number }): Promise<PostPage> {
  let cards = await getPostCards(opts.locale)
  if (opts.category) cards = cards.filter((p) => p.categories.some((c) => c.slug === opts.category))
  const { start, end, page, pages } = paginate(cards.length, opts.page ?? 1)
  const slice = cards.slice(start, end)
  const featured = page === 1 ? (slice[0] ?? null) : null
  return { featured, posts: featured ? slice.slice(1) : slice, page, pages, total: cards.length }
}

/** Number of list pages for a locale (and optional category). */
export async function countPostPages(locale: Locale, category?: string): Promise<number> {
  let cards = await getPostCards(locale)
  if (category) cards = cards.filter((p) => p.categories.some((c) => c.slug === category))
  return paginate(cards.length, 1).pages
}

/** Latest posts, optionally in one category. */
export async function latestPosts(locale: Locale, opts: { category?: string; limit?: number } = {}): Promise<PostCard[]> {
  const cards = await getPostCards(locale)
  const filtered = opts.category ? cards.filter((p) => p.categories.some((c) => c.slug === opts.category)) : cards
  // Prefer posts written in this locale for compact sections.
  const ordered = [...filtered].sort((a, b) => Number(b.locale === locale) - Number(a.locale === locale) || b.publishedAt.localeCompare(a.publishedAt))
  return ordered.slice(0, opts.limit ?? 3)
}

function score(candidate: PostCard, categories: Set<string>, tags: Set<string>): number {
  let s = 0
  for (const t of candidate.tags) if (tags.has(t)) s += 2
  for (const c of candidate.categories) if (categories.has(c.slug)) s += 1
  return s
}

function rank(cards: PostCard[], locale: Locale, categories: Set<string>, tags: Set<string>) {
  return cards
    .map((p) => ({ p, s: score(p, categories, tags) }))
    .filter((x) => x.s > 0)
    .sort(
      (a, b) =>
        b.s - a.s ||
        Number(b.p.locale === locale) - Number(a.p.locale === locale) ||
        b.p.publishedAt.localeCompare(a.p.publishedAt),
    )
    .map((x) => x.p)
}

/** Posts sharing categories or tags with a post (never the post itself or its translations). */
export async function getRelatedPosts(post: Pick<PostCard, 'translationGroup' | 'tags' | 'categories'>, locale: Locale, limit = 3): Promise<PostCard[]> {
  const cards = (await getPostCards(locale)).filter((p) => p.translationGroup !== post.translationGroup)
  const related = rank(cards, locale, new Set(post.categories.map((c) => c.slug)), new Set(post.tags))
  if (related.length >= limit) return related.slice(0, limit)
  // Top up with the newest posts so the block is never half empty.
  const extra = cards.filter((p) => !related.includes(p))
  return [...related, ...extra].slice(0, limit)
}

/**
 * Posts for a condition or treatment page: posts tagged with any of `tags`, then (if needed) posts in
 * categories of the same sub-brand.
 */
export async function getPostsForTopic(locale: Locale, tags: string[], brand?: BlogBrand, limit = 3): Promise<PostCard[]> {
  const cards = await getPostCards(locale)
  const tagged = rank(cards, locale, new Set(), new Set(tags))
  if (tagged.length >= limit || !brand || brand === 'both') return tagged.slice(0, limit)
  const sameBrand = cards.filter((p) => !tagged.includes(p) && p.categories.some((c) => c.brand === brand))
  return [...tagged, ...sameBrand].slice(0, limit)
}

// ----------------------------------------------------------------------------- single post

export type PostResult = {
  post: BlogPost
  /** True when the requested locale has no version and English is shown instead. */
  fallback: boolean
  /** Locales this slug is published in (for hreflang and the language switch). */
  available: Locale[]
  /** Title of the English version (used by the OG image for Hindi posts). */
  englishTitle: string | null
}

/** A published post by slug for a locale, falling back to English. */
export async function getPost(slug: string, locale: Locale): Promise<PostResult | null> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blog, TAGS.blogPost(slug), TAGS.blogCategories)
  const rows = await db.query.blog_posts.findMany({
    columns: {
      ...CARD_COLUMNS,
      content_html: true,
      toc: true,
      faqs: true,
      author_id: true,
      reviewed_by: true,
      reviewed_at: true,
      seo_title: true,
      seo_description: true,
      seo_keywords: true,
    },
    with: CARD_WITH,
    where: and(eq(blog_posts.slug, slug), published),
  })
  if (!rows.length) return null
  const exact = rows.find((r) => r.locale === locale)
  const en = rows.find((r) => r.locale === 'en')
  const row = exact ?? en
  if (!row) return null
  const post: BlogPost = {
    ...toCard(row),
    contentHtml: row.content_html ?? '',
    toc: parseToc(row.toc),
    faqs: cleanFaqs(row.faqs),
    authorId: row.author_id,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    seoKeywords: row.seo_keywords,
  }
  return {
    post,
    fallback: !exact,
    available: rows.map((r) => r.locale as Locale).sort(),
    englishTitle: en?.title ?? null,
  }
}

/** Distinct published slugs (generateStaticParams). */
export async function listPostSlugs(): Promise<string[]> {
  const all = await getAllPublishedCards()
  return [...new Set(all.map((p) => p.slug))]
}

// ----------------------------------------------------------------------------- search

export type SearchResult = { posts: PostCard[]; query: string }

/**
 * Search over title, excerpt and body text: every word of the query must appear in one of them
 * (case-insensitive, partial words match). Request-time: call from a component inside <Suspense>.
 */
export async function searchPosts(rawQuery: string, locale: Locale, limit = 24): Promise<SearchResult> {
  const query = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 80)
  if (query.length < 2) return { posts: [], query }
  const locales: Locale[] = locale === 'en' ? ['en'] : ['hi', 'en']
  const words = query.split(' ')
  const rows = await db.query.blog_posts.findMany({
    columns: CARD_COLUMNS,
    with: CARD_WITH,
    where: and(
      published,
      inArray(blog_posts.locale, locales),
      ...words.map((w) => or(contains(blog_posts.title, w), contains(blog_posts.excerpt, w), contains(blog_posts.content_text, w))),
    ),
    orderBy: [desc(blog_posts.published_at)],
    limit,
  })

  const cards = rows.map(toCard)
  // Hindi readers: drop English rows whose Hindi translation is also in the results.
  const groupsInLocale = new Set(cards.filter((c) => c.locale === locale).map((c) => c.translationGroup))
  const deduped = cards.filter((c) => c.locale === locale || !groupsInLocale.has(c.translationGroup))
  deduped.sort((a, b) => Number(b.locale === locale) - Number(a.locale === locale))
  return { posts: deduped, query }
}

// ----------------------------------------------------------------------------- sitemap

export type SitemapPost = { slug: string; locales: Locale[]; lastModified: string; image: string | null }
export type SitemapCategory = { slug: string; lastModified: string }

/** Posts (with the locales they exist in) and categories that have posts, for sitemap.xml. */
export async function getBlogSitemap(): Promise<{ posts: SitemapPost[]; categories: SitemapCategory[]; lastModified: string | null }> {
  const all = await getAllPublishedCards()
  const bySlug = new Map<string, SitemapPost>()
  const catLatest = new Map<string, string>()
  for (const p of all) {
    const entry = bySlug.get(p.slug) ?? { slug: p.slug, locales: [], lastModified: p.updatedAt, image: null }
    entry.image ??= p.coverImage
    if (!entry.locales.includes(p.locale)) entry.locales.push(p.locale)
    if (p.updatedAt > entry.lastModified) entry.lastModified = p.updatedAt
    bySlug.set(p.slug, entry)
    for (const c of p.categories) {
      const prev = catLatest.get(c.slug)
      if (!prev || p.updatedAt > prev) catLatest.set(c.slug, p.updatedAt)
    }
  }
  const lastModified = all.reduce<string | null>((m, p) => (!m || p.updatedAt > m ? p.updatedAt : m), null)
  return {
    posts: [...bySlug.values()].map((p) => ({ ...p, locales: p.locales.sort() })),
    categories: [...catLatest.entries()].map(([slug, lastModified]) => ({ slug, lastModified })),
    lastModified,
  }
}
