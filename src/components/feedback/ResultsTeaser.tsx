import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getResults } from '@/lib/data/feedback'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
import { ResultCard } from './ResultCard'
import { resultLabels } from './labels'
import { resultCards } from './results-data'

/**
 * Up to `limit` published before/after cases (written consent on file, enforced by the database)
 * with a link to /results. Renders its own <section>. Returns null when no case is published.
 */
export async function ResultsTeaser({ brand, limit = 3 }: { brand?: 'kesh' | 'derma' | 'both'; limit?: number }) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const cases = await getResults({ brand, limit: Math.max(1, limit) })
  if (!cases.length) return null
  const cards = await resultCards(cases, locale)
  const r = t.feedback.results
  const labels = resultLabels(t)

  return (
    <Section>
      <div className="mb-10 flex flex-col gap-6 md:mb-12 md:flex-row md:items-end md:justify-between">
        <SectionHeading eyebrow={r.eyebrow} title={r.title} lead={r.lead} brand={brand ?? 'both'} />
        <ButtonLink href={href(locale, '/results')} variant="outline" arrow className="self-start md:self-auto">
          {r.seeAll}
        </ButtonLink>
      </div>
      <div
        className={cn(
          'grid gap-6',
          cards.length === 1 ? 'max-w-md' : cards.length === 2 ? 'sm:grid-cols-2 lg:max-w-4xl' : 'sm:grid-cols-2 lg:grid-cols-3',
        )}
      >
        {cards.map((c) => (
          <ResultCard key={c.id} item={c} labels={labels} />
        ))}
      </div>
    </Section>
  )
}
