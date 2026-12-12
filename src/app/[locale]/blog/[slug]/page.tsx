import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Languages } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, isLocale, type Locale } from '@/i18n/config'
import { format } from '@/i18n/translate'
import { SITE_URL } from '@/config/site'
import { tx } from '@/lib/i18n-text'
import { getClinic } from '@/lib/settings'
import { pageMetadata, localizedUrl, parseKeywords, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, blogPostingLd, breadcrumbLd, faqLd } from '@/lib/seo/jsonld'
import { getDoctorById, getPrimaryDoctor } from '@/lib/data/clinic'
import { getContentCards } from '@/lib/data/content'
import { getPost, getRelatedPosts, listPostSlugs, type BlogPost } from '@/lib/data/blog'
import { PostCover } from '@/components/blog/PostCover'
import { PostBadges, PostGrid } from '@/components/blog/PostCard'
import { AuthorBox, BookingCta, Byline, FaqAccordion, MedicalDisclaimer, TableOfContents, TableOfContentsCompact, TopicLinks } from '@/components/blog/PostParts'
import { ReadingProgress } from '@/components/blog/ReadingProgress'
import { ShareActions } from '@/components/blog/ShareActions'
import { articleProse } from '@/components/blog/prose'

type Props = PageProps<'/[locale]/blog/[slug]'>

export async function generateStaticParams() {
  const slugs = await listPostSlugs()
  // Cache Components needs at least one value; an unknown slug renders the 404 page.
  return slugs.length ? slugs.map((slug) => ({ slug })) : [{ slug: 'welcome' }]
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, locale, clinic] = await Promise.all([params, getLocale(), getClinic()])
  const result = await getPost(slug, locale)
  if (!result) notFound()
  const { post, fallback, available } = result
  const city = placeOf(clinic)
  return pageMetadata({
    locale,
    path: `/blog/${slug}`,
    title: withCity(post.seoTitle || post.title, city),
    description: withCity(post.seoDescription || post.excerpt || '', city),
    available,
    type: 'article',
    publishedTime: post.publishedAt,
    modifiedTime: post.updatedAt,
    canonicalLocale: fallback ? 'en' : undefined,
    keywords: postKeywords(post, fallback ? 'en' : locale),
  })
}

export default async function BlogPostPage({ params }: Props) {
  const locale = await getLocale()
  return (
    <Suspense fallback={<ArticleSkeleton />}>
      <Article params={params} locale={locale} />
    </Suspense>
  )
}

/** The post's own search phrases, else its topics (tags) and category names. */
function postKeywords(post: BlogPost, locale: Locale): string[] {
  const own = parseKeywords(post.seoKeywords)
  if (own.length) return own
  const categories = post.categories.map((c) => tx(c.name, locale))
  return parseKeywords(locale === 'en' ? post.tags.map((tag) => tag.replace(/-/g, ' ')) : [], categories)
}

function ArticleSkeleton() {
  return (
    <div aria-hidden className="kd-container max-w-4xl animate-pulse py-14">
      <div className="h-6 w-40 rounded-full bg-cream" />
      <div className="mt-6 h-14 w-full rounded-xl bg-cream" />
      <div className="mt-3 h-14 w-2/3 rounded-xl bg-cream" />
      <div className="mt-10 aspect-[16/9] rounded-[var(--radius-card)] bg-cream" />
    </div>
  )
}

async function Article({ params, locale }: { params: Props['params']; locale: Locale }) {
  const { slug } = await params
  const [result, t, clinic] = await Promise.all([getPost(slug, locale), getDictionary(), getClinic()])
  if (!result) notFound()
  const { post, fallback } = result
  const [author, reviewer, related, topics, primaryDoctor] = await Promise.all([
    getDoctorById(post.authorId),
    getDoctorById(post.reviewedBy),
    getRelatedPosts(post, locale, 3),
    getContentCards(post.tags, locale),
    getPrimaryDoctor(),
  ])

  const contentLocale: Locale = isLocale(post.locale) ? post.locale : 'en'
  const lang = contentLocale !== locale ? contentLocale : undefined
  const url = localizedUrl(contentLocale, `/blog/${post.slug}`)
  const primary = post.categories[0]
  const categoryName = primary ? tx(primary.name, locale) : undefined
  const share = {
    title: t.blog.post.shareTitle,
    whatsapp: t.blog.post.shareWhatsapp,
    whatsappLabel: t.blog.post.shareWhatsappLabel,
    copy: t.blog.post.copyLink,
    copied: t.blog.post.copied,
    share: t.blog.post.share,
  }
  const shareText = format(t.blog.post.shareText, { title: post.title })
  const faq = faqLd(post.faqs)
  const description = withCity(post.seoDescription || post.excerpt || '', placeOf(clinic))

  return (
    <>
      <ReadingProgress targetId="article-body" label={t.blog.post.readingProgress} />
      <article>
        <header className="kd-container max-w-6xl pt-8 md:pt-14 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16">
          <div className="min-w-0 max-w-[48rem] lg:col-start-2">
          <nav aria-label="Breadcrumb" className="text-sm text-muted">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link href={href(locale)} className="hover:text-green-800">
                  {t.blog.post.breadcrumbHome}
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li>
                <Link href={href(locale, '/blog')} className="hover:text-green-800">
                  {t.blog.post.breadcrumbBlog}
                </Link>
              </li>
              {primary && (
                <>
                  <li aria-hidden>/</li>
                  <li>
                    <Link href={href(locale, `/blog/category/${primary.slug}`)} className="hover:text-green-800">
                      {categoryName}
                    </Link>
                  </li>
                </>
              )}
            </ol>
          </nav>

          {fallback && (
            <p className="mt-6 flex items-start gap-2.5 rounded-xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-800" role="note">
              <Languages aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t.common.language.englishOnly}
            </p>
          )}

          <PostBadges post={post} locale={locale} className="mt-7" />
          <h1 lang={lang} className="mt-5 text-[2.35rem] leading-[1.06] font-medium text-green-950 sm:text-5xl md:text-[3.6rem]">
            {post.title}
          </h1>
          {post.excerpt && (
            <p lang={lang} className="mt-5 max-w-3xl text-lg leading-relaxed text-muted md:text-xl">
              {post.excerpt}
            </p>
          )}
          <div className="mt-8">
            <Byline post={post} author={author} reviewer={reviewer} locale={locale} />
          </div>
          </div>
        </header>

        <div className="kd-container mt-8 max-w-6xl md:mt-12">
          <PostCover
            src={post.coverImage}
            alt={post.coverAlt}
            seed={post.slug}
            brand={post.brand}
            category={categoryName}
            size="hero"
            priority
            className="rounded-[var(--radius-card)]"
          />
        </div>

        <div className="kd-container mt-10 grid max-w-6xl gap-12 md:mt-14 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-28 space-y-10">
              <TableOfContents items={post.toc} locale={locale} />
              <ShareActions url={url} text={shareText} labels={share} compact />
            </div>
          </aside>

          <div id="article-body" className="min-w-0 max-w-[44rem]">
            <TableOfContentsCompact items={post.toc} locale={locale} />
            <div lang={lang} className={articleProse} dangerouslySetInnerHTML={{ __html: post.contentHtml }} />
            <FaqAccordion faqs={post.faqs} locale={locale} lang={lang} />
            <TopicLinks cards={topics} locale={locale} />
            <ShareActions url={url} text={shareText} labels={share} className="mt-12 lg:hidden" />
            <MedicalDisclaimer locale={locale} />
            <AuthorBox doctor={author} locale={locale} />
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="kd-container mt-20 pb-16 md:mt-28 md:pb-20">
          <p className="kd-eyebrow text-gold-700">{t.blog.post.relatedEyebrow}</p>
          <h2 id="related-title" className="mt-2 mb-8 text-3xl font-medium text-green-950 md:text-4xl">
            {t.blog.post.related}
          </h2>
          <PostGrid posts={related} locale={locale} />
        </section>
      )}

      <div className={related.length ? undefined : 'mt-20'}>
        <BookingCta brand={post.brand} locale={locale} />
      </div>

      <JsonLd
        data={[
          ...blogPostingLd({
            title: post.title,
            description,
            url,
            // Uploaded images are stored as site paths (/uploads/...); structured data needs absolute URLs.
            image: post.coverImage ? new URL(post.coverImage, SITE_URL).href : `${url}/opengraph-image`,
            publishedAt: post.publishedAt,
            modifiedAt: post.updatedAt,
            authorName: author ? tx(author.name, contentLocale) : 'KeshDerma Clinic',
            authorUrl: localizedUrl(contentLocale, '/doctor'),
            // DOCTOR_ID is the primary doctor (the /doctor page); other doctors are named, not linked.
            authorIsDoctor: Boolean(author && author.id === primaryDoctor?.id),
            reviewedBy: reviewer ? tx(reviewer.name, contentLocale) : null,
            reviewerIsDoctor: Boolean(reviewer && reviewer.id === primaryDoctor?.id),
            reviewedAt: post.reviewedAt,
            keywords: postKeywords(post, contentLocale),
            locale: contentLocale,
          }),
          breadcrumbLd([
            { name: t.blog.post.breadcrumbHome, url: localizedUrl(locale, '/') },
            { name: t.blog.post.breadcrumbBlog, url: localizedUrl(locale, '/blog') },
            ...(primary ? [{ name: categoryName ?? primary.slug, url: localizedUrl(locale, `/blog/category/${primary.slug}`) }] : []),
            { name: post.title, url: localizedUrl(locale, `/blog/${post.slug}`) },
          ]),
          ...(faq ? [faq] : []),
        ]}
      />
    </>
  )
}
