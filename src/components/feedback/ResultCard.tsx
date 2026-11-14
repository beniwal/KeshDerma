import Link from 'next/link'
import { format, plural } from '@/i18n/translate'
import { PillBadge } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { CompareSlider } from './CompareSlider'
import type { ResultCardData, ResultLabels } from './types'

/** One consented before/after case: compare slider, title, duration, condition link and consent note. */
export function ResultCard({ item, labels, className }: { item: ResultCardData; labels: ResultLabels; className?: string }) {
  return (
    <figure className={cn('flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-paper p-3 shadow-soft', className)}>
      <CompareSlider
        beforeUrl={item.beforeUrl}
        afterUrl={item.afterUrl}
        beforeAlt={format(labels.imageAlt, { title: item.title, label: labels.before })}
        afterAlt={format(labels.imageAlt, { title: item.title, label: labels.after })}
        labels={{ before: labels.before, after: labels.after, slider: labels.slider, value: labels.sliderValue }}
      />
      <figcaption className="flex flex-1 flex-col px-3 pt-5 pb-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {item.brand !== 'both' && <PillBadge tone={item.brand === 'derma' ? 'gold' : 'green'} className="[&:lang(hi)]:text-[0.75rem] [&:lang(hi)]:tracking-normal">{labels.brand[item.brand]}</PillBadge>}
          {item.durationWeeks ? (
            <span className="text-xs font-semibold tracking-wide text-muted [&:lang(hi)]:tracking-normal">
              {labels.duration}: {plural(labels.weeks, item.durationWeeks)}
            </span>
          ) : null}
        </div>
        <h3 className="text-[1.2rem] leading-snug font-semibold text-ink">{item.title}</h3>
        {item.summary && <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{item.summary}</p>}
        {item.condition && (
          <p className="mt-3 text-sm">
            <span className="text-muted">{labels.condition}: </span>
            <Link href={item.condition.href} className="font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950">
              {item.condition.title}
            </Link>
          </p>
        )}
        <p className="mt-auto flex gap-2 pt-5 text-xs leading-relaxed text-muted">
          <svg viewBox="0 0 16 16" aria-hidden className="mt-0.5 size-3.5 shrink-0 fill-none stroke-gold-600" strokeWidth="1.5">
            <path d="M8 1.5 2.5 3.5v4c0 3.2 2.3 5.9 5.5 7 3.2-1.1 5.5-3.8 5.5-7v-4L8 1.5Z" />
            <path d="m5.5 8 1.8 1.8L10.8 6.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {labels.consent}
        </p>
      </figcaption>
    </figure>
  )
}
