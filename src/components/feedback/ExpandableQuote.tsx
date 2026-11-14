'use client'
import { useId, useState } from 'react'
import { cn } from '@/components/ui/cn'

/** Long quotes are clamped with a "Read more" toggle; short ones render as-is. */
export function ExpandableQuote({
  text,
  lang,
  readMore,
  readLess,
  className,
  threshold = 240,
}: {
  text: string
  lang?: string | null
  readMore: string
  readLess: string
  className?: string
  threshold?: number
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const long = text.length > threshold
  const deva = Boolean(lang && lang.startsWith('hi'))
  return (
    <div>
      <blockquote
        id={id}
        lang={lang ?? undefined}
        className={cn(
          'font-display text-[1.28rem] leading-[1.5] text-green-950 md:text-[1.36rem]',
          deva && 'text-[1.12rem] leading-[1.8] md:text-[1.18rem]',
          long && !open && 'line-clamp-6',
          className,
        )}
        style={deva ? { fontFamily: 'var(--font-deva-display)' } : undefined}
      >
        <p className="whitespace-pre-line">{text}</p>
      </blockquote>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="mt-3 text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950"
        >
          {open ? readLess : readMore}
        </button>
      )}
    </div>
  )
}
