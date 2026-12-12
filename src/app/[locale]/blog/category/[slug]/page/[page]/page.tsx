import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, locales } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { tx } from '@/lib/i18n-text'
import { pageMetadata } from '@/lib/seo/metadata'
import { countPostPages, getBlogCategories, getBlogCategory } from '@/lib/data/blog'
import { BlogHero, PostListing } from '@/components/blog/BlogListing'
import { CategoryChips } from '@/components/blog/BlogNav'

type Props = PageProps<'/[locale]/blog/category/[slug]/page/[page]'>

// Prerendered for every category page that exists; blocking keeps it working without JavaScript
// and gives out-of-range pages a real 404.
export const instant = false

/** Later pages of a category (/blog/category/skin-care/page/2 …). Page 1 is the category page. */
export async function generateStaticParams({ params }: { params: { slug: string } }) {
  const counts = await Promise.all(locales.map((l) => countPostPages(l, params.slug)))
  const max = Math.max(2, ...counts)
  return Array.from({ length: max - 1 }, (_, i) => ({ page: String(i + 2) }))
}

async function resolve(params: Props['params']) {
  const [{ slug, page: raw }, locale] = await Promise.all([params, getLocale()])
  const page = /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : 0
  const category = await getBlogCategory(slug)
  if (!category || page < 2 || page > (await countPostPages(locale, slug))) notFound()
  return { category, page, locale }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ category, page, locale }, t] = await Promise.all([resolve(params), getDictionary()])
  const name = tx(category.name, locale)
  return pageMetadata({
    locale,
    path: `/blog/category/${category.slug}/page/${page}`,
    title: `${format(t.blog.meta.categoryTitle, { category: name })} – ${format(t.blog.meta.pageSuffix, { page })}`,
    description: `${format(t.blog.meta.pageSuffix, { page })}: ${tx(category.description, locale) || format(t.blog.meta.categoryDescription, { category: name }).replace(/,\s*\{city\}/, '')}`,
  })
}

export default async function BlogCategoryListPage({ params }: Props) {
  const [{ category, page, locale }, t, categories] = await Promise.all([resolve(params), getDictionary(), getBlogCategories()])
  return (
    <>
      <BlogHero
        locale={locale}
        eyebrow={t.blog.list.categoryEyebrow}
        title={tx(category.name, locale)}
        lead={tx(category.description, locale) || null}
        back={{ href: href(locale, '/blog'), label: t.blog.list.allArticles }}
      />
      <div className="kd-container py-10 md:py-14">
        <CategoryChips categories={categories} active={category.slug} locale={locale} />
        <div className="mt-10 md:mt-12">
          <PostListing locale={locale} category={category.slug} page={page} basePath={href(locale, `/blog/category/${category.slug}`)} />
        </div>
      </div>
    </>
  )
}
