'use client'
import { useCallback, useEffect, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { format } from '@/i18n/translate'
import { cn } from '@/components/ui/cn'
import { TestimonialCard } from './TestimonialCard'
import type { CardLabels, CarouselLabels, Slide } from './types'

const REDUCED = '(prefers-reduced-motion: reduce)'

function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

/** True when the visitor asked the OS for reduced motion (false during server rendering). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  )
}

/**
 * Accessible testimonial slider (Embla): swipe or drag, previous/next buttons, dot navigation and
 * left/right arrow keys. Slides jump instead of animating when reduced motion is requested.
 */
export function TestimonialsCarousel({
  items,
  labels,
  carousel,
  className,
}: {
  items: Slide[]
  labels: CardLabels
  carousel: CarouselLabels
  className?: string
}) {
  const reduced = usePrefersReducedMotion()
  const [viewportRef, api] = useEmblaCarousel({
    align: 'start',
    containScroll: 'trimSnaps',
    duration: reduced ? 0 : 28,
    skipSnaps: false,
  })
  const [selected, setSelected] = useState(0)
  const [snaps, setSnaps] = useState<number[]>([])
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)

  const sync = useCallback(() => {
    if (!api) return
    setSnaps(api.scrollSnapList())
    setSelected(api.selectedScrollSnap())
    setCanPrev(api.canScrollPrev())
    setCanNext(api.canScrollNext())
  }, [api])

  useEffect(() => {
    if (!api) return
    // Subscribe to Embla's select/reInit events; the first sync happens on the next frame.
    const frame = requestAnimationFrame(sync)
    api.on('select', sync).on('reInit', sync)
    return () => {
      cancelAnimationFrame(frame)
      api.off('select', sync).off('reInit', sync)
    }
  }, [api, sync])

  const scrollPrev = useCallback(() => api?.scrollPrev(reduced), [api, reduced])
  const scrollNext = useCallback(() => api?.scrollNext(reduced), [api, reduced])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      scrollPrev()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      scrollNext()
    }
  }

  const showControls = snaps.length > 1
  const total = items.length

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={carousel.region}
      onKeyDown={onKeyDown}
      className={cn('relative', className)}
    >
      <div ref={viewportRef} className="-mx-1 overflow-hidden px-1 py-2">
        <div className="-ml-5 flex touch-pan-y">
          {items.map((item, i) => (
            <div
              key={`${item.kind}-${item.id}`}
              role="group"
              aria-roledescription="slide"
              aria-label={format(carousel.slide, { n: i + 1, total })}
              className="min-w-0 shrink-0 grow-0 basis-[88%] pl-5 sm:basis-1/2 lg:basis-1/3"
            >
              <TestimonialCard item={item} labels={labels} />
            </div>
          ))}
        </div>
      </div>

      {showControls && (
        <div className="mt-7 flex items-center justify-between gap-6">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={carousel.region}>
            {snaps.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => api?.scrollTo(i, reduced)}
                aria-label={format(carousel.goTo, { n: i + 1 })}
                aria-current={i === selected ? 'true' : undefined}
                className="group/dot flex size-6 items-center justify-center rounded-full"
              >
                <span
                  aria-hidden
                  className={cn(
                    'block h-1.5 rounded-full transition-all duration-300',
                    i === selected ? 'w-6 bg-green-800' : 'w-1.5 bg-line-strong group-hover/dot:bg-subtle',
                  )}
                />
              </button>
            ))}
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={scrollPrev}
              disabled={!canPrev}
              aria-label={carousel.prev}
              className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-ink text-ink transition-colors hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              onClick={scrollNext}
              disabled={!canNext}
              aria-label={carousel.next}
              className="flex size-11 items-center justify-center rounded-full border-[1.5px] border-ink text-ink transition-colors hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronRight aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
