import { cacheLife, cacheTag } from 'next/cache'
import { dictionaryFor, getLocale } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { TAGS } from '@/lib/cache-tags'
import { getPostsForTopic } from '@/lib/data/blog'
import { ButtonLink } from '@/components/ui/Button'
import { PostGrid } from './PostCard'

/**
 * Posts related to a condition/treatment page: matches `tags` (e.g. the page slug) and falls back
 * to posts in categories of the same sub-brand. Renders nothing when there are no posts.
 */
export async function RelatedPostsForTopic({ tags, brand, limit = 3 }: { tags: string[]; brand?: 'kesh' | 'derma' | 'both'; limit?: number }) {
  const locale = await getLocale()
  return <TopicPosts locale={locale} tags={[...tags].sort()} brand={brand} limit={limit} />
}

async function TopicPosts({ locale, tags, brand, limit }: { locale: Locale; tags: string[]; brand?: 'kesh' | 'derma' | 'both'; limit: number }) {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.blog, TAGS.blogCategories)
  const posts = await getPostsForTopic(locale, tags, brand, limit)
  if (!posts.length) return null
  const t = (await dictionaryFor(locale)).blog
  return (
    <section aria-labelledby="topic-posts-title" className="py-16 md:py-24">
      <div className="kd-container">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className={brand === 'derma' ? 'kd-eyebrow text-gold-700' : 'kd-eyebrow text-green-700'}>{t.topic.eyebrow}</p>
            <h2 id="topic-posts-title" className="mt-2 text-3xl leading-tight font-medium text-green-950 md:text-4xl">
              {t.topic.title}
            </h2>
          </div>
          <ButtonLink href={href(locale, '/blog')} variant="ghost" arrow className="self-start sm:self-auto">
            {t.latest.seeAll}
          </ButtonLink>
        </div>
        <PostGrid posts={posts} locale={locale} />
      </div>
    </section>
  )
}
