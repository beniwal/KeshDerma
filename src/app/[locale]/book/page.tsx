import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { Eyebrow } from '@/components/ui/primitives'
import { BookingFlow } from '@/components/booking/BookingFlow'
import { FlowSkeleton } from '@/components/booking/ui'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const t = (await getDictionary()).booking
  return {
    title: t.meta.title,
    description: t.meta.description,
    alternates: { canonical: href(locale, '/book'), languages: { en: '/en/book', hi: '/hi/book' } },
  }
}

/**
 * Booking stepper. The hero and skeleton are the static shell; the step itself depends on the
 * URL (?service=&mode=&date=&time=) and live availability, so it streams in behind Suspense.
 */
export default async function BookPage({ searchParams }: PageProps<'/[locale]/book'>) {
  const locale = await getLocale()
  const t = (await getDictionary()).booking
  return (
    <>
      <section className="border-b border-line/70 bg-gradient-to-b from-green-50/80 to-ivory">
        <div className="kd-container py-7 md:py-12">
          <Eyebrow>{t.hero.eyebrow}</Eyebrow>
          <h1 className="mt-2 text-[2.15rem] leading-[1.05] font-medium text-green-950 md:text-5xl">{t.hero.title}</h1>
          <p className="mt-3 max-w-xl text-[1rem] leading-relaxed text-muted md:text-lg">{t.hero.lead}</p>
          <ul className="mt-5 hidden flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-green-900 sm:flex">
            {t.hero.points.map((p) => (
              <li key={p} className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-green-700" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="kd-container py-7 pb-16 md:py-10 md:pb-24">
        <Suspense fallback={<FlowSkeleton label={t.time.loading} />}>
          <BookingFlow locale={locale} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}
