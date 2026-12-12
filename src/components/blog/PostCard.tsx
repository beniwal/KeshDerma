import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { formatDate } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import type { PostCard as PostCardData } from '@/lib/data/blog'
import { PillBadge } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { PostCover } from './PostCover'

export const brandTone = { kesh: 'green', derma: 'gold', both: 'neutral' } as const

export function postHref(locale: Locale, slug: string) {
  return href(locale, `/blog/${slug}`)
}

/** Category chip + "English" badge shown above card titles. */
export async function PostBadges({ post, locale, className }: { post: PostCardData; locale: Locale; className?: string }) {
  const t = (await dictionaryFor(locale)).blog
  const primary = post.categories[0]
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {primary && <PillBadge tone={brandTone[primary.brand]}>{tx(primary.name, locale)}</PillBadge>}
      {post.locale !== locale && (
        <PillBadge tone="neutral" className="border-dashed bg-transparent text-muted">
          <span lang="en">{t.list.englishBadge}</span>
        </PillBadge>
      )}
    </div>
  )
}

export async function PostMeta({ post, locale, className }: { post: PostCardData; locale: Locale; className?: string }) {
  const common = (await dictionaryFor(locale)).common
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 text-[0.82rem] text-subtle', className)}>
      <time dateTime={post.publishedAt}>{formatDate(post.publishedAt, 'date', locale)}</time>
      <span aria-hidden>·</span>
      <span>{format(common.time.readTime, { count: post.readingMinutes })}</span>
    </p>
  )
}

/** Grid card: cover, category chip, title, excerpt, date and read time. The whole card is clickable. */
export function PostCard({ post, locale, headingLevel = 'h3', priority }: { post: PostCardData; locale: Locale; headingLevel?: 'h2' | 'h3'; priority?: boolean }) {
  const Heading = headingLevel
  const primary = post.categories[0]
  const lang = post.locale !== locale ? post.locale : undefined
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-lift">
      <PostCover
        src={post.coverImage}
        alt={post.coverAlt}
        seed={post.slug}
        brand={post.brand}
        category={primary ? tx(primary.name, locale) : undefined}
        priority={priority}
      />
      <div className="flex flex-1 flex-col p-6 md:p-7">
        <PostBadges post={post} locale={locale} />
        <Heading lang={lang} className="font-display mt-4 text-[1.55rem] leading-[1.15] font-medium text-green-950 md:text-[1.7rem]">
          <Link href={postHref(locale, post.slug)} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {post.title}
          </Link>
        </Heading>
        {post.excerpt && (
          <p lang={lang} className="mt-3 line-clamp-3 text-[0.97rem] leading-relaxed text-muted">
            {post.excerpt}
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-4 pt-6">
          <PostMeta post={post} locale={locale} />
          <ArrowUpRight aria-hidden className="size-5 shrink-0 text-green-800 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </div>
      </div>
    </article>
  )
}

/** Large card for the latest post: cover on one side, text on the other. */
export async function FeaturedPostCard({ post, locale }: { post: PostCardData; locale: Locale }) {
  const t = (await dictionaryFor(locale)).blog
  const primary = post.categories[0]
  const lang = post.locale !== locale ? post.locale : undefined
  return (
    <article className="group relative grid overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper shadow-soft transition-shadow duration-300 hover:shadow-lift lg:grid-cols-[1.15fr_1fr]">
      <PostCover
        src={post.coverImage}
        alt={post.coverAlt}
        seed={post.slug}
        brand={post.brand}
        category={primary ? tx(primary.name, locale) : undefined}
        size="featured"
        priority
      />
      <div className="flex flex-col justify-center p-7 md:p-10 lg:p-12">
        <p className="kd-eyebrow mb-4 text-gold-700">{t.list.featured}</p>
        <PostBadges post={post} locale={locale} />
        <h2 lang={lang} className="mt-5 text-[2rem] leading-[1.08] font-medium text-green-950 md:text-[2.5rem]">
          <Link href={postHref(locale, post.slug)} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && (
          <p lang={lang} className="mt-4 text-[1.05rem] leading-relaxed text-muted">
            {post.excerpt}
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <PostMeta post={post} locale={locale} />
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-800">
            {t.list.readArticle}
            <ArrowUpRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </div>
    </article>
  )
}

export function PostGrid({ posts, locale, headingLevel }: { posts: PostCardData[]; locale: Locale; headingLevel?: 'h2' | 'h3' }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
      {posts.map((p) => (
        <li key={p.id}>
          <PostCard post={p} locale={locale} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  )
}
