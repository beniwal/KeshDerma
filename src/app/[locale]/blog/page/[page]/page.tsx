import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, locales } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { getClinic } from '@/lib/settings'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { getBlogCategories, countPostPages } from '@/lib/data/blog'
import { BlogHero, PostListing } from '@/components/blog/BlogListing'
import { CategoryChips } from '@/components/blog/BlogNav'

type Props = PageProps<'/[locale]/blog/page/[page]'>

// Every page number is prerendered (generateStaticParams), so this is static HTML in production.
// Blocking is allowed so pages work without JavaScript and out-of-range pages return a real 404.
export const instant = false

/** Later pages of the blog list (/blog/page/2 …). Page 1 is /blog. */
export async function generateStaticParams() {
  const counts = await Promise.all(locales.map((l) => countPostPages(l)))
  const max = Math.max(2, ...counts)
  return Array.from({ length: max - 1 }, (_, i) => ({ page: String(i + 2) }))
}

function pageNumber(raw: string): number | null {
  return /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ page: raw }, locale, t, clinic] = await Promise.all([params, getLocale(), getDictionary(), getClinic()])
  const page = pageNumber(raw)
  if (!page || page < 2) notFound()
  const suffix = format(t.blog.meta.pageSuffix, { page })
  return pageMetadata({
    locale,
    path: `/blog/page/${page}`,
    title: `${t.blog.meta.title} – ${suffix}`,
    // Each page in the series gets its own description, not page 1's.
    description: `${suffix}: ${withCity(t.blog.meta.description, placeOf(clinic))}`,
  })
}

export default async function BlogListPage({ params }: Props) {
  const [{ page: raw }, locale, t, categories] = await Promise.all([params, getLocale(), getDictionary(), getBlogCategories()])
  const page = pageNumber(raw)
  // Page 1 lives at /blog; pages past the end are not found (checked before anything streams).
  if (!page || page < 2 || page > (await countPostPages(locale))) notFound()
  return (
    <>
      <BlogHero locale={locale} eyebrow={t.blog.hero.eyebrow} title={t.blog.hero.title} lead={t.blog.hero.lead} />
      <div className="kd-container py-10 md:py-14">
        <CategoryChips categories={categories} active={null} locale={locale} />
        <div className="mt-10 md:mt-12">
          <PostListing locale={locale} page={page} basePath={href(locale, '/blog')} />
        </div>
      </div>
    </>
  )
}
