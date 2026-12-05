'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import Image from 'next/image'
import { Maximize2 } from 'lucide-react'
import { cn } from '@/components/ui/cn'

const MAPS = [
  { key: 'male', src: '/images/body-map/male.webp', width: 1004, height: 812 },
  { key: 'female', src: '/images/body-map/female.webp', width: 1104, height: 800 },
  { key: 'child', src: '/images/body-map/child.webp', width: 1229, height: 800 },
] as const
type MapKey = (typeof MAPS)[number]['key']

export type BodyMapLabels = {
  tabsLabel: string
  tabs: Record<MapKey, string>
  alt: Record<MapKey, string>
  open: string
  note: string
  external: string
}

/**
 * Male, female and child body maps showing where Kshudra Roga and Kushtha conditions appear,
 * as tabs (WAI-ARIA tabs pattern: arrow keys, Home and End move between them).
 */
export function BodyMap({ labels }: { labels: BodyMapLabels }) {
  const [active, setActive] = useState<MapKey>('male')
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({})

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = MAPS.findIndex((m) => m.key === active)
    const next =
      e.key === 'ArrowRight' ? (i + 1) % MAPS.length
      : e.key === 'ArrowLeft' ? (i - 1 + MAPS.length) % MAPS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? MAPS.length - 1
      : null
    if (next === null) return
    e.preventDefault()
    setActive(MAPS[next].key)
    tabs.current[MAPS[next].key]?.focus()
  }

  return (
    <div>
      <div role="tablist" aria-label={labels.tabsLabel} onKeyDown={onKeyDown} className="inline-flex gap-1 rounded-full border border-line bg-paper p-1">
        {MAPS.map((m) => (
          <button
            key={m.key}
            ref={(el) => {
              tabs.current[m.key] = el
            }}
            type="button"
            role="tab"
            id={`body-map-tab-${m.key}`}
            aria-selected={active === m.key}
            aria-controls={`body-map-panel-${m.key}`}
            tabIndex={active === m.key ? 0 : -1}
            onClick={() => setActive(m.key)}
            className={cn(
              'h-10 rounded-full px-5 text-[0.95rem] font-semibold transition-colors',
              active === m.key ? 'bg-green-700 text-white shadow-soft' : 'text-ink/75 hover:text-green-800',
            )}
          >
            {labels.tabs[m.key]}
          </button>
        ))}
      </div>

      {MAPS.map((m) => (
        <div
          key={m.key}
          role="tabpanel"
          id={`body-map-panel-${m.key}`}
          aria-labelledby={`body-map-tab-${m.key}`}
          hidden={active !== m.key}
          className="mt-6"
        >
          <a
            href={m.src}
            target="_blank"
            rel="noopener noreferrer"
            className="group block overflow-hidden rounded-[var(--radius-card)] border border-line bg-white p-3 shadow-soft sm:p-5"
          >
            <Image
              src={m.src}
              alt={labels.alt[m.key]}
              width={m.width}
              height={m.height}
              sizes="(min-width: 1280px) 1100px, 100vw"
              className="mx-auto h-auto w-full max-w-[1100px]"
            />
            <span className="mt-3 flex items-center justify-end gap-1.5 border-t border-line pt-3 text-sm font-semibold text-green-800 transition-colors group-hover:text-green-950">
              <Maximize2 aria-hidden className="size-3.5" />
              {labels.open}
              <span className="sr-only"> ({labels.tabs[m.key]}) {labels.external}</span>
            </span>
          </a>
        </div>
      ))}
      <p className="mt-4 text-[0.9rem] leading-relaxed text-muted">{labels.note}</p>
    </div>
  )
}
