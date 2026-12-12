import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic } from '@/lib/settings'
import { pageMetadata, localizedUrl, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, breadcrumbLd } from '@/lib/seo/jsonld'
import { getBlogCategories } from '@/lib/data/blog'
import { BlogHero, PostListing } from '@/components/blog/BlogListing'
import { CategoryChips } from '@/components/blog/BlogNav'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  return pageMetadata({
    locale,
    path: '/blog',
    title: t.blog.meta.title,
    description: withCity(t.blog.meta.description, placeOf(clinic)),
    keywords: t.blog.meta.keywords,
  })
}

/** Page 1 of the blog. Reads no request data, so the whole list is static HTML. */
export default async function BlogIndexPage() {
  const [locale, t, categories] = await Promise.all([getLocale(), getDictionary(), getBlogCategories()])
  return (
    <>
      <BlogHero locale={locale} eyebrow={t.blog.hero.eyebrow} title={t.blog.hero.title} lead={t.blog.hero.lead} />
      <div className="kd-container py-10 md:py-14">
        <CategoryChips categories={categories} active={null} locale={locale} />
        <div className="mt-10 md:mt-12">
          <PostListing locale={locale} page={1} basePath={href(locale, '/blog')} />
        </div>
      </div>
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Blog',
            name: t.blog.meta.title,
            url: localizedUrl(locale, '/blog'),
            inLanguage: locale === 'hi' ? 'hi-IN' : 'en-IN',
            publisher: { '@type': 'MedicalClinic', name: 'KeshDerma Clinic' },
          },
          breadcrumbLd([
            { name: t.blog.post.breadcrumbHome, url: localizedUrl(locale, '/') },
            { name: t.blog.post.breadcrumbBlog, url: localizedUrl(locale, '/blog') },
          ]),
        ]}
      />
    </>
  )
}
