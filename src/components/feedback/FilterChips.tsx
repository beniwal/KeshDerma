'use client'
import { cn } from '@/components/ui/cn'

/** Toggle-button group for client-side filters (aria-pressed). */
export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string
  options: { value: T; label: string; tone?: 'green' | 'gold' }[]
  value: T
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
              active
                ? 'border-green-900 bg-green-900 text-white'
                : 'border-line-strong bg-paper text-ink hover:border-green-700 hover:text-green-800',
            )}
          >
            {o.tone && (
              <span aria-hidden className={cn('size-2 rounded-full', o.tone === 'gold' ? 'bg-gold-500' : 'bg-green-600')} />
            )}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Replace one query parameter in the address bar without a navigation. */
export function replaceQueryParam(key: string, value: string | null) {
  const url = new URL(window.location.href)
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}
