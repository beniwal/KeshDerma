'use client'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { TestimonialCard } from './TestimonialCard'
import { FilterChips, replaceQueryParam } from './FilterChips'
import type { CardLabels, TestimonialSlide } from './types'

type BrandFilter = 'all' | 'kesh' | 'derma'

export type TestimonialsFilterLabels = { filterLabel: string; all: string; kesh: string; derma: string; empty: string }

export function TestimonialsGrid({ items, labels }: { items: TestimonialSlide[]; labels: CardLabels }) {
  return (
    <div className="columns-1 gap-6 md:columns-2 lg:columns-3 [&>*]:mb-6 [&>*]:break-inside-avoid">
      {items.map((item) => (
        <TestimonialCard key={item.id} item={item} labels={labels} />
      ))}
    </div>
  )
}

/** Approved testimonials with a hair / skin filter (client-side, keeps the page static). */
export function TestimonialsBrowser({
  items,
  labels,
  filters,
}: {
  items: TestimonialSlide[]
  labels: CardLabels
  filters: TestimonialsFilterLabels
}) {
  const params = useSearchParams()
  const [brand, setBrand] = useState<BrandFilter>(() => {
    const b = params.get('brand')
    return b === 'kesh' || b === 'derma' ? b : 'all'
  })
  const visible = items.filter((t) => brand === 'all' || t.brand === brand || t.brand === 'both')
  const hasBrands = items.some((t) => t.brand === 'kesh') && items.some((t) => t.brand === 'derma')

  return (
    <div>
      {hasBrands && (
        <FilterChips<BrandFilter>
          label={filters.filterLabel}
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
          className="mb-8"
        />
      )}
      {visible.length ? (
        <TestimonialsGrid items={visible} labels={labels} />
      ) : (
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-12 text-center text-muted" aria-live="polite">
          {filters.empty}
        </p>
      )}
    </div>
  )
}
