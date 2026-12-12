import { Suspense } from 'react'
import type { Metadata } from 'next'
import { CalendarCheck, ShieldCheck } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { pageMetadata } from '@/lib/seo/metadata'
import { getResults } from '@/lib/data/feedback'
import { PageHero } from '@/components/marketing/PageHero'
import { Section } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { ResultsBrowser, ResultsGrid } from '@/components/feedback/ResultsBrowser'
import { resultLabels } from '@/components/feedback/labels'
import { resultCards } from '@/components/feedback/results-data'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const p = t.feedback.resultsPage
  return pageMetadata({ locale, path: '/results', title: p.metaTitle, description: p.metaDescription, keywords: p.metaKeywords })
}

/**
 * Before/after gallery. The full list of published (consented) cases is cached; the hair/skin and
 * condition filters run in the browser so the page stays a static shell.
 */
export default async function ResultsPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const cards = await resultCards(await getResults(), locale)
  const p = t.feedback.resultsPage
  const f = t.feedback
  const labels = resultLabels(t)

  const promise = (
    <aside className="rounded-[var(--radius-card)] border border-line bg-paper p-7 shadow-soft md:p-8">
      <p className="kd-eyebrow mb-5 flex items-center gap-2 text-gold-700">
        <ShieldCheck aria-hidden className="size-4" />
        {p.promiseTitle}
      </p>
      <ol className="space-y-4">
        {[p.promise1, p.promise2, p.promise3].map((text, i) => (
          <li key={i} className="flex gap-4">
            <span aria-hidden className="kd-numeral w-7 shrink-0 text-2xl leading-none text-gold-600">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="text-[0.98rem] leading-relaxed text-ink/85">{text}</span>
          </li>
        ))}
      </ol>
    </aside>
  )

  return (
    <>
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.results, path: '/results' }]}
        homeLabel={t.pages.shared.home}
        breadcrumbLabel={t.pages.shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        aside={promise}
      />

      <Section className="py-14 md:py-20">
        {cards.length > 0 ? (
          <>
            <Suspense fallback={<ResultsGrid cards={cards} labels={labels} />}>
              <ResultsBrowser
                cards={cards}
                labels={labels}
                filters={{
                  filterLabel: p.filterLabel,
                  filterBrand: p.filterBrand,
                  filterCondition: p.filterCondition,
                  allConditions: p.allConditions,
                  all: f.brand.all,
                  kesh: f.brand.kesh,
                  derma: f.brand.derma,
                  count: p.count,
                  noMatch: p.noMatch,
                  clearFilters: p.clearFilters,
                }}
              />
            </Suspense>
            <p className="mt-10 max-w-3xl border-t border-line pt-6 text-sm leading-relaxed text-muted">
              {t.common.disclaimer.results} {t.common.disclaimer.short}
            </p>
          </>
        ) : (
          <div className="mx-auto max-w-2xl rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-14 text-center md:px-12">
            <ShieldCheck aria-hidden className="mx-auto mb-5 size-9 stroke-[1.25] text-gold-600" />
            <h2 className="text-3xl font-medium text-green-950 md:text-4xl">{p.emptyTitle}</h2>
            <p className="mx-auto mt-4 max-w-md leading-relaxed text-muted">{p.empty}</p>
          </div>
        )}
      </Section>

      <Section tint="green" className="py-14 md:py-20">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-3xl font-medium text-white md:text-4xl">{p.ctaTitle}</h2>
            <p className="mt-3 leading-relaxed text-white/80">{p.ctaBody}</p>
          </div>
          <ButtonLink href={href(locale, '/book')} variant="gold" size="lg" icon={<CalendarCheck aria-hidden className="size-5" />} className="self-start md:self-auto">
            {p.cta}
          </ButtonLink>
        </div>
      </Section>
    </>
  )
}
