import { cacheLife, cacheTag } from 'next/cache'
import { dictionaryFor, getLocale } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { TAGS } from '@/lib/cache-tags'
import { latestPosts } from '@/lib/data/blog'
import { ButtonLink } from '@/components/ui/Button'
import { Section } from '@/components/ui/primitives'
import { PostGrid } from './PostCard'

/**
 * Grid of the latest published posts for the current locale, optionally filtered by category slug.
 * Renders nothing when there are no posts. `heading={false}` drops the section heading (the caller
 * provides its own). It renders its own page-width section, so callers place it directly in the
 * page. Safe in the static shell: cached per locale/category/limit.
 */
export async function LatestPostsSection({ category, limit = 3, heading = true }: { category?: string; limit?: number; heading?: boolean }) {
  const locale = await getLocale()
  return <LatestPosts locale={locale} category={category} limit={limit} heading={heading} />
}

async function LatestPosts({ locale, category, limit, heading }: { locale: Locale; category?: string; limit: number; heading: boolean }) {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blog, TAGS.blogCategories)
  const posts = await latestPosts(locale, { category, limit })
  if (!posts.length) return null
  const t = (await dictionaryFor(locale)).blog.latest
  const all = href(locale, category ? `/blog/category/${category}` : '/blog')
  return (
    <Section id="latest-posts">
      {heading && (
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between md:mb-10">
          <div>
            <p className="kd-eyebrow text-gold-700">{t.eyebrow}</p>
            <h2 className="mt-2 text-[2.1rem] leading-[1.08] font-medium text-green-950 sm:text-[2.6rem]">{t.title}</h2>
          </div>
          <ButtonLink href={all} variant="outline" arrow className="self-start sm:self-auto">
            {t.seeAll}
          </ButtonLink>
        </div>
      )}
      <PostGrid posts={posts} locale={locale} />
      {!heading && (
        <div className="mt-8">
          <ButtonLink href={all} variant="outline" arrow>
            {t.seeAll}
          </ButtonLink>
        </div>
      )}
    </Section>
  )
}
