'use client'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { plural } from '@/i18n/translate'
import { ResultCard } from './ResultCard'
import { FilterChips, replaceQueryParam } from './FilterChips'
import type { ResultCardData, ResultLabels } from './types'

type BrandFilter = 'all' | 'kesh' | 'derma'

export type ResultsFilterLabels = {
  filterLabel: string
  filterBrand: string
  filterCondition: string
  allConditions: string
  all: string
  kesh: string
  derma: string
  /** "{count} case|{count} cases" */
  count: string
  noMatch: string
  clearFilters: string
}

function parseBrand(v: string | null): BrandFilter {
  return v === 'kesh' || v === 'derma' ? v : 'all'
}

export function ResultsGrid({ cards, labels }: { cards: ResultCardData[]; labels: ResultLabels }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((c) => (
        <ResultCard key={c.id} item={c} labels={labels} />
      ))}
    </div>
  )
}

/**
 * Client-side filter over the cached list of published cases (keeps the page static).
 * Reads ?brand= and ?condition= on load and keeps them in the URL for sharing.
 */
export function ResultsBrowser({
  cards,
  labels,
  filters,
}: {
  cards: ResultCardData[]
  labels: ResultLabels
  filters: ResultsFilterLabels
}) {
  const params = useSearchParams()
  const conditions = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of cards) if (c.condition) map.set(c.condition.slug, c.condition.title)
    return [...map.entries()].map(([slug, title]) => ({ slug, title })).sort((a, b) => a.title.localeCompare(b.title))
  }, [cards])
  const brands = useMemo(() => new Set(cards.map((c) => c.brand)), [cards])

  const [brand, setBrand] = useState<BrandFilter>(() => parseBrand(params.get('brand')))
  const [condition, setCondition] = useState<string>(() => {
    const c = params.get('condition')
    return c && conditions.some((x) => x.slug === c) ? c : ''
  })

  const visible = cards.filter(
    (c) => (brand === 'all' || c.brand === brand || c.brand === 'both') && (!condition || c.condition?.slug === condition),
  )

  // Only offer hair/skin chips when both lines have cases; otherwise one chip would filter to nothing.
  const showBrandFilter = brands.has('kesh') && brands.has('derma')

  return (
    <div>
      <div className="mb-8 flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-center md:justify-between" role="search" aria-label={filters.filterLabel}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {showBrandFilter && (
            <FilterChips<BrandFilter>
              label={filters.filterBrand}
              value={brand}
              onChange={(v) => {
                setBrand(v)
                replaceQueryParam('brand', v === 'all' ? null : v)
              }}
              options={[
                { value: 'all', label: filters.all },
                { value: 'kesh', label: filters.kesh, tone: 'green' },
                { value: 'derma', label: filters.derma, tone: 'gold' },
              ]}
            />
          )}
          {conditions.length > 1 && (
            <label className="flex items-center gap-3 text-sm">
              <span className="font-semibold text-ink">{filters.filterCondition}</span>
              <select
                value={condition}
                onChange={(e) => {
                  setCondition(e.target.value)
                  replaceQueryParam('condition', e.target.value || null)
                }}
                className="h-10 rounded-full border border-line-strong bg-paper px-4 pr-8 text-sm text-ink focus:border-green-700 focus:outline-none"
              >
                <option value="">{filters.allConditions}</option>
                {conditions.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <p className="text-sm text-muted" aria-live="polite">
          {plural(filters.count, visible.length)}
        </p>
      </div>

      {visible.length ? (
        <ResultsGrid cards={visible} labels={labels} />
      ) : (
        <div className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-14 text-center">
          <p className="text-muted">{filters.noMatch}</p>
          <button
            type="button"
            onClick={() => {
              setBrand('all')
              setCondition('')
              replaceQueryParam('brand', null)
              replaceQueryParam('condition', null)
            }}
            className="mt-4 text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4"
          >
            {filters.clearFilters}
          </button>
        </div>
      )}
    </div>
  )
}
