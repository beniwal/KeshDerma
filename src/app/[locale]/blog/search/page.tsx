import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { pageMetadata } from '@/lib/seo/metadata'
import { getBlogCategories } from '@/lib/data/blog'
import { BlogHero, SearchResults } from '@/components/blog/BlogListing'
import { CategoryChips } from '@/components/blog/BlogNav'

// Results depend on ?q= for every request: render them in the first response (no static shell needed),
// so the plain GET search form also works without JavaScript.
export const instant = false

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  return pageMetadata({ locale, path: '/blog/search', title: t.blog.meta.searchTitle, description: t.blog.hero.lead, noindex: true })
}

export default async function BlogSearchPage({ searchParams }: PageProps<'/[locale]/blog/search'>) {
  const [locale, t, categories, sp] = await Promise.all([getLocale(), getDictionary(), getBlogCategories(), searchParams])
  const q = typeof sp.q === 'string' ? sp.q : ''
  return (
    <>
      <BlogHero locale={locale} eyebrow={t.blog.hero.eyebrow} title={t.blog.search.title} searchDefault={q} back={{ href: href(locale, '/blog'), label: t.blog.list.allArticles }} />
      <div className="kd-container py-10 md:py-14">
        <SearchResults locale={locale} q={q} />
        <div className="mt-16 border-t border-line pt-10">
          <CategoryChips categories={categories} active={null} locale={locale} />
        </div>
      </div>
    </>
  )
}
