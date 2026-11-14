'use client'
import Image from 'next/image'
import { useState, useSyncExternalStore } from 'react'
import * as Slider from 'react-compare-slider/components'
import { useReactCompareSlider } from 'react-compare-slider/hooks'
import { format } from '@/i18n/translate'
import { cn } from '@/components/ui/cn'

const noop = () => () => {}

/** False during server rendering and hydration, true afterwards. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
}

/**
 * Before/after comparison. The divider is a focusable slider (left/right arrow keys move it 5%),
 * labelled in the visitor's language. Movement is not animated when reduced motion is requested
 * (handled by react-compare-slider).
 */
export function CompareSlider({
  beforeUrl,
  afterUrl,
  beforeAlt,
  afterAlt,
  labels,
  className,
  sizes = '(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw',
}: {
  beforeUrl: string
  afterUrl: string
  beforeAlt: string
  afterAlt: string
  labels: { before: string; after: string; slider: string; value: string }
  className?: string
  sizes?: string
}) {
  const hydrated = useHydrated()
  const frame = cn('relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-cream', className)
  const badges = (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute top-3 left-3 z-[2] rounded-full bg-green-950/70 px-2.5 py-1 text-[0.65rem] font-semibold tracking-[0.18em] [&:lang(hi)]:text-[0.72rem] [&:lang(hi)]:tracking-normal text-white uppercase backdrop-blur-sm"
      >
        {labels.before}
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute top-3 right-3 z-[2] rounded-full bg-white/90 px-2.5 py-1 text-[0.65rem] font-semibold tracking-[0.18em] [&:lang(hi)]:text-[0.72rem] [&:lang(hi)]:tracking-normal text-green-950 uppercase backdrop-blur-sm"
      >
        {labels.after}
      </span>
    </>
  )

  // The slider library's inline styles differ between server and browser, so the server (and
  // visitors without JavaScript) get a static half-and-half view; the interactive slider mounts after hydration.
  if (!hydrated) {
    return (
      <div className={frame}>
        <Image src={afterUrl} alt={afterAlt} fill sizes={sizes} className="object-cover" />
        <div className="absolute inset-0" style={{ clipPath: 'inset(0 50% 0 0)' }}>
          <Image src={beforeUrl} alt={beforeAlt} fill sizes={sizes} className="object-cover" />
        </div>
        <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(6,42,18,0.45)]" />
        {badges}
      </div>
    )
  }
  return <InteractiveSlider {...{ beforeUrl, afterUrl, beforeAlt, afterAlt, labels, sizes, frame, badges }} />
}

function InteractiveSlider({
  beforeUrl,
  afterUrl,
  beforeAlt,
  afterAlt,
  labels,
  sizes,
  frame,
  badges,
}: {
  beforeUrl: string
  afterUrl: string
  beforeAlt: string
  afterAlt: string
  labels: { before: string; after: string; slider: string; value: string }
  sizes: string
  frame: string
  badges: React.ReactNode
}) {
  const [position, setPosition] = useState(50)
  const slider = useReactCompareSlider({ defaultPosition: 50, keyboardIncrement: '5%', onPositionChange: setPosition })
  const pct = Math.round(100 - position)

  return (
    <Slider.Provider {...slider}>
      <Slider.Root className={frame}>
        <Slider.Item item="itemOne" className="relative">
          <Image src={beforeUrl} alt={beforeAlt} fill sizes={sizes} className="object-cover" draggable={false} />
        </Slider.Item>
        <Slider.Item item="itemTwo" className="relative">
          <Image src={afterUrl} alt={afterAlt} fill sizes={sizes} className="object-cover" draggable={false} />
        </Slider.Item>
        <Slider.HandleRoot aria-label={labels.slider} aria-valuetext={format(labels.value, { percent: pct })}>
          <Slider.Handle
            buttonStyle={{
              width: '2.75rem',
              height: '2.75rem',
              backgroundColor: 'rgba(6, 42, 18, 0.55)',
              border: '1.5px solid #fff',
              boxShadow: '0 4px 14px rgba(6, 42, 18, 0.35)',
            }}
            linesStyle={{ boxShadow: '0 0 6px rgba(6, 42, 18, 0.45)' }}
          />
        </Slider.HandleRoot>
        {badges}
      </Slider.Root>
    </Slider.Provider>
  )
}
