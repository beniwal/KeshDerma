import Image from 'next/image'
import Link from 'next/link'
import { BadgeCheck, CalendarDays, ChevronDown, Clock, ShieldAlert } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { formatDate, formatISODate } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import type { DoctorRow } from '@/lib/data/clinic'
import type { BlogPost } from '@/lib/data/blog'
import type { ContentCard } from '@/lib/data/content'
import { contentPath } from '@/lib/data/content'
import type { Faq, TocItem } from '@/lib/blog/content'
import { bookingServiceFor, type BlogBrand } from '@/lib/blog/listing'
import { Emblem, BotanicalSprig } from '@/components/ui/brand'
import { ButtonLink } from '@/components/ui/Button'
import { LeafDivider } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'

/** A registration number is shown only once the clinic has entered a real one. */
export function displayRegistration(value: string | null | undefined): string | null {
  const v = value?.trim()
  return v && !/^todo/i.test(v) ? v : null
}

function DoctorAvatar({ doctor, size }: { doctor: DoctorRow | null; size: number }) {
  if (doctor?.photo_url) {
    return (
      <Image
        src={doctor.photo_url}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover ring-2 ring-gold-200"
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-ivory ring-1 ring-gold-300" style={{ width: size, height: size }}>
      <Emblem size={Math.round(size * 0.82)} />
    </span>
  )
}

/** Author, medical review, date and read time under the title. */
export async function Byline({ post, author, reviewer, locale }: { post: BlogPost; author: DoctorRow | null; reviewer: DoctorRow | null; locale: Locale }) {
  const { blog: t, common } = await dictionaryFor(locale)
  const reviewerName = reviewer ? tx(reviewer.name, locale) : null
  return (
    <div className="flex flex-col gap-5 border-y border-line py-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3.5">
        <DoctorAvatar doctor={author} size={48} />
        <div className="text-sm leading-snug">
          {author && (
            <p>
              <span className="text-muted">{t.post.writtenBy} </span>
              <Link href={href(locale, '/doctor')} className="font-semibold text-green-900 hover:underline">
                {tx(author.name, locale)}
              </Link>
            </p>
          )}
          {reviewerName && post.reviewedAt && (
            <p className="mt-1 flex items-center gap-1.5 text-green-800">
              <BadgeCheck aria-hidden className="size-4 shrink-0 text-gold-600" />
              {format(t.post.reviewedBy, { name: reviewerName, date: formatISODate(post.reviewedAt, 'dateLong', locale) })}
            </p>
          )}
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays aria-hidden className="size-4" />
          <time dateTime={post.publishedAt}>{format(t.post.publishedOn, { date: formatDate(post.publishedAt, 'dateLong', locale) })}</time>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden className="size-4" />
          {format(common.time.readTime, { count: post.readingMinutes })}
        </span>
      </p>
    </div>
  )
}

function TocList({ items }: { items: TocItem[] }) {
  return (
    <ol className="space-y-2.5 text-[0.92rem] leading-snug">
      {items.map((it) => (
        <li key={it.id} className={it.level === 3 ? 'pl-4' : undefined}>
          <a
            href={`#${it.id}`}
            className={cn(
              'block border-l-2 border-transparent pl-3 transition-colors hover:border-gold-500 hover:text-green-900',
              it.level === 3 ? 'text-muted' : 'font-medium text-ink',
            )}
          >
            {it.text}
          </a>
        </li>
      ))}
    </ol>
  )
}

/** Desktop: sticky list beside the article. */
export async function TableOfContents({ items, locale }: { items: TocItem[]; locale: Locale }) {
  if (!items.length) return null
  const t = (await dictionaryFor(locale)).blog.post
  return (
    <nav aria-labelledby="toc-title">
      <p id="toc-title" className="kd-eyebrow mb-4 text-gold-700">
        {t.toc}
      </p>
      <TocList items={items} />
    </nav>
  )
}

/** Phones and tablets: a collapsible box above the article body (no JavaScript). */
export async function TableOfContentsCompact({ items, locale }: { items: TocItem[]; locale: Locale }) {
  if (!items.length) return null
  const t = (await dictionaryFor(locale)).blog.post
  return (
    <details className="group mb-10 rounded-2xl border border-line bg-paper lg:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span className="kd-eyebrow text-gold-700">{t.toc}</span>
        <ChevronDown aria-hidden className="size-4 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-line px-5 py-4">
        <TocList items={items} />
      </div>
    </details>
  )
}

/** FAQ accordion (native <details>, works without JavaScript). FAQPage JSON-LD is added by the page. */
export async function FaqAccordion({ faqs, locale, lang }: { faqs: Faq[]; locale: Locale; lang?: string }) {
  if (!faqs.length) return null
  const t = (await dictionaryFor(locale)).blog.post
  return (
    <section id="faq" aria-labelledby="faq-title" className="mt-16" lang={lang}>
      <h2 id="faq-title" className="text-3xl font-medium text-green-950 md:text-[2.2rem]">
        {t.faqTitle}
      </h2>
      <LeafDivider className="mt-4" />
      <div className="mt-8 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
        {faqs.map((f, i) => (
          <details key={i} className="group px-5 md:px-7" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-5 text-[1.02rem] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <span>{f.q}</span>
              <ChevronDown aria-hidden className="mt-1 size-4 shrink-0 text-gold-700 transition-transform group-open:rotate-180" />
            </summary>
            <p className="pb-6 leading-relaxed text-muted">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

/** Links from the post's tags to the matching condition and treatment pages. */
export async function TopicLinks({ cards, locale }: { cards: ContentCard[]; locale: Locale }) {
  if (!cards.length) return null
  const t = (await dictionaryFor(locale)).blog.post
  return (
    <div className="mt-12">
      <p className="kd-eyebrow mb-3 text-muted">{t.topics}</p>
      <ul className="flex flex-wrap gap-2">
        {cards.map((c) => (
          <li key={`${c.type}-${c.slug}`}>
            <Link
              href={href(locale, contentPath(c.type, c.slug))}
              className={cn(
                'inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium transition-colors',
                c.brand === 'derma' ? 'border-gold-200 bg-gold-50 text-gold-800 hover:border-gold-500' : 'border-green-200 bg-green-50 text-green-800 hover:border-green-600',
              )}
            >
              {c.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export async function MedicalDisclaimer({ locale }: { locale: Locale }) {
  const { blog: t, common } = await dictionaryFor(locale)
  return (
    <aside id="disclaimer" aria-labelledby="disclaimer-title" className="mt-12 flex gap-4 rounded-2xl border border-gold-200 bg-gold-50/70 p-5 md:p-6">
      <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" />
      <div className="text-[0.92rem] leading-relaxed text-ink/85">
        <p id="disclaimer-title" className="font-semibold text-gold-800">
          {t.post.disclaimerTitle}
        </p>
        <p className="mt-1.5">{t.post.disclaimer}</p>
        <p className="mt-1.5 text-muted">{common.disclaimer.short}</p>
      </div>
    </aside>
  )
}

/** Doctor author box: photo (or emblem), title, qualifications, registration and a link to the profile. */
export async function AuthorBox({ doctor, locale }: { doctor: DoctorRow | null; locale: Locale }) {
  if (!doctor) return null
  const t = (await dictionaryFor(locale)).blog.post
  const bio = tx(doctor.bio, locale)
  const registration = displayRegistration(doctor.registration_no)
  return (
    <section id="author" aria-labelledby="author-title" className="relative mt-12 overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-8">
      <BotanicalSprig className="absolute -right-6 -bottom-10 h-56 text-green-900/[0.05]" />
      <p className="kd-eyebrow text-gold-700">{t.aboutAuthor}</p>
      <div className="relative mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
        <DoctorAvatar doctor={doctor} size={88} />
        <div className="min-w-0">
          <h2 id="author-title" className="text-[1.9rem] leading-tight font-medium text-green-950">
            {tx(doctor.name, locale)}
          </h2>
          {doctor.title && <p className="mt-1 font-medium text-green-800">{tx(doctor.title, locale)}</p>}
          {(doctor.qualifications.length > 0 || registration) && (
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
              {doctor.qualifications.length > 0 && <span>{doctor.qualifications.join(', ')}</span>}
              {registration && <span>{format(t.registration, { number: registration })}</span>}
            </p>
          )}
          {bio && <p className="mt-4 line-clamp-4 leading-relaxed text-ink/85">{bio}</p>}
          <ButtonLink href={href(locale, '/doctor')} variant="outline" size="sm" arrow className="mt-5">
            {t.viewProfile}
          </ButtonLink>
        </div>
      </div>
    </section>
  )
}

/** Booking call to action in the post's sub-brand colours, linking to the matching consultation. */
export async function BookingCta({ brand, locale }: { brand: BlogBrand; locale: Locale }) {
  const t = (await dictionaryFor(locale)).blog.cta
  const service = bookingServiceFor(brand)
  const copy =
    brand === 'kesh'
      ? { eyebrow: t.keshEyebrow, title: t.keshTitle, text: t.keshText }
      : brand === 'derma'
        ? { eyebrow: t.dermaEyebrow, title: t.dermaTitle, text: t.dermaText }
        : { eyebrow: t.bothEyebrow, title: t.bothTitle, text: t.bothText }
  const tone = brand === 'derma' ? 'bg-gold-50 border-gold-200' : brand === 'kesh' ? 'bg-green-50 border-green-200' : 'bg-cream border-line'
  return (
    <section className="kd-container pb-16 md:pb-24">
      <div className={cn('relative overflow-hidden rounded-[var(--radius-card)] border px-6 py-10 md:px-12 md:py-14', tone)}>
        <BotanicalSprig className={cn('absolute -top-8 right-4 hidden h-[140%] md:block', brand === 'derma' ? 'text-gold-600/15' : 'text-green-800/10')} />
        <div className="relative max-w-2xl">
          <p className={cn('kd-eyebrow', brand === 'derma' ? 'text-gold-700' : 'text-green-700')}>{copy.eyebrow}</p>
          <h2 className="mt-3 text-[2rem] leading-[1.1] font-medium text-green-950 md:text-[2.6rem]">{copy.title}</h2>
          <p className="mt-4 text-[1.02rem] leading-relaxed text-ink/80">{copy.text}</p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <ButtonLink href={href(locale, service ? `/book?service=${service}` : '/book')} variant={brand === 'derma' ? 'gold' : 'primary'} arrow>
              {t.book}
            </ButtonLink>
            <span className="text-xs text-muted">{t.note}</span>
          </div>
        </div>
      </div>
    </section>
  )
}
