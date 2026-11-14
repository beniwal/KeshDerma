'use client'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/components/ui/cn'

export type DateChip = {
  date: string
  top: string // weekday or "Today"
  day: string // day of month
  month: string
  href: string | null // null = not bookable
  selected: boolean
  badge?: string // e.g. "Closed", "Full"
  ariaLabel: string
}

/**
 * Horizontal date strip. Server-rendered links (works without JavaScript); the only client code
 * centres the selected date and powers the desktop arrows.
 */
export function DateStrip({ chips, labels }: { chips: DateChip[]; labels: { earlier: string; later: string; dates: string } }) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroller.current
    const sel = el?.querySelector<HTMLElement>('[aria-current="date"]')
    if (el && sel) el.scrollLeft = sel.offsetLeft - el.clientWidth / 2 + sel.clientWidth / 2
  }, [])
  const nudge = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * Math.max(240, (scroller.current.clientWidth ?? 600) * 0.7), behavior: 'smooth' })

  return (
    <div className="relative">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-ink">{labels.dates}</p>
        <div className="hidden gap-1.5 md:flex">
          <button type="button" onClick={() => nudge(-1)} aria-label={labels.earlier} className="flex size-9 items-center justify-center rounded-full border border-line bg-white text-green-900 hover:border-green-700">
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={() => nudge(1)} aria-label={labels.later} className="flex size-9 items-center justify-center rounded-full border border-line bg-white text-green-900 hover:border-green-700">
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div ref={scroller} className="kd-scroll-x relative -mx-5 scroll-px-5 gap-2 px-5 pt-1 pb-3 md:mx-0 md:scroll-px-0 md:px-0" role="list" aria-label={labels.dates}>
        {chips.map((c) => {
          const inner = (
            <>
              <span className={cn('text-[0.7rem] font-semibold tracking-wide uppercase', c.selected ? 'text-white/80' : 'text-muted')}>{c.top}</span>
              <span className={cn('kd-numeral text-[1.9rem]', c.selected ? 'text-white' : c.href ? 'text-green-950' : 'text-subtle')}>{c.day}</span>
              <span className={cn('text-[0.7rem]', c.selected ? 'text-white/80' : c.href ? 'text-muted' : 'text-subtle')}>{c.badge ?? c.month}</span>
            </>
          )
          const base = 'flex h-[5.5rem] w-[4.4rem] flex-col items-center justify-center gap-0.5 rounded-2xl border text-center transition-colors'
          return c.href ? (
            <Link
              key={c.date}
              role="listitem"
              href={c.href}
              scroll={false}
              aria-label={c.ariaLabel}
              aria-current={c.selected ? 'date' : undefined}
              className={cn(base, c.selected ? 'border-green-800 bg-green-800 shadow-lift' : 'border-line bg-white hover:border-green-700 hover:bg-green-50')}
            >
              {inner}
            </Link>
          ) : (
            <span key={c.date} role="listitem" aria-label={c.ariaLabel} className={cn(base, 'border-dashed border-line bg-cream/60')}>
              {inner}
            </span>
          )
        })}
      </div>
    </div>
  )
}
