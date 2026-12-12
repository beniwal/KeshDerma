import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { tx } from '@/lib/i18n-text'
import { getClinic } from '@/lib/settings'
import { pageMetadata, localizedUrl, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, breadcrumbLd } from '@/lib/seo/jsonld'
import { getBlogCategories, getBlogCategory } from '@/lib/data/blog'
import { BlogHero, ListingSkeleton, PostListing } from '@/components/blog/BlogListing'
import { CategoryChips } from '@/components/blog/BlogNav'

type Props = PageProps<'/[locale]/blog/category/[slug]'>

export async function generateStaticParams() {
  const categories = await getBlogCategories()
  // Cache Components needs at least one value; an unknown slug renders the 404 page.
  return categories.length ? categories.map((c) => ({ slug: c.slug })) : [{ slug: 'hair-care' }]
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, locale, t, clinic] = await Promise.all([params, getLocale(), getDictionary(), getClinic()])
  const category = await getBlogCategory(slug)
  if (!category) notFound()
  const name = tx(category.name, locale)
  const description = tx(category.description, locale) || withCity(format(t.blog.meta.categoryDescription, { category: name }), placeOf(clinic))
  return pageMetadata({ locale, path: `/blog/category/${slug}`, title: format(t.blog.meta.categoryTitle, { category: name }), description })
}

export default async function BlogCategoryPage({ params }: Props) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  return (
    <>
      <Suspense fallback={<BlogHero locale={locale} eyebrow={t.blog.list.categoryEyebrow} title={t.blog.hero.title} placeholder />}>
        <CategoryHeader params={params} locale={locale} />
      </Suspense>
      <div className="kd-container py-10 md:py-14">
        <Suspense fallback={<div aria-hidden className="h-10" />}>
          <Chips params={params} locale={locale} />
        </Suspense>
        <div className="mt-10 md:mt-12">
          <Suspense fallback={<ListingSkeleton />}>
            <CategoryResults params={params} locale={locale} />
          </Suspense>
        </div>
      </div>
    </>
  )
}

async function CategoryHeader({ params, locale }: { params: Props['params']; locale: Locale }) {
  const { slug } = await params
  const [category, t] = await Promise.all([getBlogCategory(slug), getDictionary()])
  if (!category) notFound()
  const name = tx(category.name, locale)
  return (
    <>
      <BlogHero
        locale={locale}
        eyebrow={t.blog.list.categoryEyebrow}
        title={name}
        lead={tx(category.description, locale) || null}
        back={{ href: href(locale, '/blog'), label: t.blog.list.allArticles }}
      />
      <JsonLd
        data={breadcrumbLd([
          { name: t.blog.post.breadcrumbHome, url: localizedUrl(locale, '/') },
          { name: t.blog.post.breadcrumbBlog, url: localizedUrl(locale, '/blog') },
          { name, url: localizedUrl(locale, `/blog/category/${slug}`) },
        ])}
      />
    </>
  )
}

async function Chips({ params, locale }: { params: Props['params']; locale: Locale }) {
  const [{ slug }, categories] = await Promise.all([params, getBlogCategories()])
  return <CategoryChips categories={categories} active={slug} locale={locale} />
}

async function CategoryResults({ params, locale }: { params: Props['params']; locale: Locale }) {
  const { slug } = await params
  const category = await getBlogCategory(slug)
  if (!category) notFound()
  return <PostListing locale={locale} category={slug} page={1} basePath={href(locale, `/blog/category/${slug}`)} />
}
