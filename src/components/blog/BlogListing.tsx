import Link from 'next/link'
import { cacheLife, cacheTag } from 'next/cache'
import { href, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format, plural } from '@/i18n/translate'
import { TAGS } from '@/lib/cache-tags'
import { listPosts, searchPosts } from '@/lib/data/blog'
import { LeafDivider } from '@/components/ui/primitives'
import { BotanicalSprig } from '@/components/ui/brand'
import { ButtonLink } from '@/components/ui/Button'
import { BlogPagination, BlogSearchForm } from './BlogNav'
import { FeaturedPostCard, PostGrid } from './PostCard'

/** Hero shared by the blog index, category and search pages. */
export function BlogHero({
  locale,
  eyebrow,
  title,
  lead,
  searchDefault,
  back,
  placeholder = false,
}: {
  locale: Locale
  eyebrow: string
  title: string
  lead?: string | null
  searchDefault?: string
  back?: { href: string; label: string }
  /** A loading stand-in: the title is not a heading, so the page's HTML keeps one h1 (the real one streams in after it). */
  placeholder?: boolean
}) {
  const Title = placeholder ? 'p' : 'h1'
  return (
    <section className="relative overflow-hidden border-b border-line bg-cream/60">
      <BotanicalSprig className="absolute -top-10 -right-10 hidden h-[130%] text-green-900/[0.06] md:block" />
      <div className="kd-container relative py-12 md:py-20">
        {back && (
          <Link href={back.href} className="mb-6 inline-flex text-sm font-medium text-muted hover:text-green-800">
            ← {back.label}
          </Link>
        )}
        <p className="kd-eyebrow text-gold-700">{eyebrow}</p>
        <Title aria-hidden={placeholder || undefined} className="mt-3 max-w-3xl text-[2.4rem] leading-[1.05] font-medium text-green-950 sm:text-5xl md:text-[3.75rem]">
          {title}
        </Title>
        <LeafDivider className="mt-6" />
        {lead && <p className="mt-5 max-w-2xl text-[1.05rem] leading-relaxed text-muted md:text-lg">{lead}</p>}
        <BlogSearchForm locale={locale} defaultValue={searchDefault} className="mt-8" />
      </div>
    </section>
  )
}

export function ListingSkeleton() {
  return (
    <div aria-hidden className="space-y-8">
      <div className="h-80 animate-pulse rounded-[var(--radius-card)] bg-cream lg:h-[24rem]" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-96 animate-pulse rounded-[var(--radius-card)] bg-cream" />
        ))}
      </div>
    </div>
  )
}

async function EmptyListing({ locale, showAll }: { locale: Locale; showAll: boolean }) {
  const t = (await dictionaryFor(locale)).blog.list
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-16 text-center">
      <p className="font-display text-2xl text-green-950">{t.empty}</p>
      {showAll && (
        <div className="mt-6 flex justify-center">
          <ButtonLink href={href(locale, '/blog')} variant="outline" arrow>
            {t.emptyAction}
          </ButtonLink>
        </div>
      )}
    </div>
  )
}

/**
 * Featured post + grid + pagination for a locale, optional category and page.
 * Cached per (locale, category, page) so every page of the list is served from the cache.
 */
export async function PostListing({ locale, category, page, basePath }: { locale: Locale; category?: string; page: number; basePath: string }) {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blog, TAGS.blogCategories)
  const t = (await dictionaryFor(locale)).blog.list
  const data = await listPosts({ locale, category, page })
  if (data.total === 0) return <EmptyListing locale={locale} showAll={Boolean(category)} />
  return (
    <div>
      {data.featured && <FeaturedPostCard post={data.featured} locale={locale} />}
      {data.posts.length > 0 && (
        <section className={data.featured ? 'mt-14 md:mt-20' : undefined} aria-labelledby="more-articles">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 id="more-articles" className="text-3xl font-medium text-green-950 md:text-4xl">
              {data.featured ? t.moreArticles : format(t.pageOf, { page: data.page, pages: data.pages })}
            </h2>
            <p className="shrink-0 text-sm text-muted">{plural(t.postCount, data.total)}</p>
          </div>
          <PostGrid posts={data.posts} locale={locale} />
        </section>
      )}
      <BlogPagination page={data.page} pages={data.pages} basePath={basePath} locale={locale} />
    </div>
  )
}

/** Search results for `q`. Request-time: render inside <Suspense>. */
export async function SearchResults({ locale, q }: { locale: Locale; q: string }) {
  const t = (await dictionaryFor(locale)).blog.search
  const query = q.trim()
  if (query.length < 2) return <p className="text-muted">{t.prompt}</p>
  const { posts } = await searchPosts(query, locale)
  return (
    <section aria-labelledby="search-results">
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="search-results" className="text-3xl font-medium text-green-950 md:text-4xl">
            {format(t.resultsFor, { q: query })}
          </h2>
          <p className="mt-1 text-sm text-muted" role="status">
            {plural(t.count, posts.length)}
          </p>
        </div>
        <Link href={href(locale, '/blog')} className="text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4">
          {t.clear}
        </Link>
      </div>
      {posts.length ? (
        <PostGrid posts={posts} locale={locale} />
      ) : (
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-12 text-center text-muted">{format(t.none, { q: query })}</p>
      )}
    </section>
  )
}
