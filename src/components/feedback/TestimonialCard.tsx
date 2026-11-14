import Image from 'next/image'
import { format } from '@/i18n/translate'
import { SampleMarker, StarRating } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { ExpandableQuote } from './ExpandableQuote'
import { YouTubeFacade } from './YouTubeFacade'
import type { CardLabels, Slide } from './types'

/** Small uppercase source label: "Google review" / "Patient feedback" / "Video story". */
function SourceLabel({ kind, labels }: { kind: 'google' | 'patient' | 'video'; labels: CardLabels }) {
  const text = kind === 'google' ? labels.google : kind === 'video' ? labels.video : labels.patient
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-semibold tracking-[0.16em] text-muted uppercase [&:lang(hi)]:text-[0.75rem] [&:lang(hi)]:tracking-normal">
      {kind === 'google' ? <GoogleDot /> : <span aria-hidden className="size-1.5 rounded-full bg-gold-500" />}
      {text}
    </span>
  )
}

/** Neutral four-colour dot used next to "Google review" (not the Google logo). */
function GoogleDot() {
  return (
    <span aria-hidden className="relative inline-block size-2.5 overflow-hidden rounded-full">
      <span className="absolute inset-0 bg-[conic-gradient(#4285F4_0_25%,#34A853_0_50%,#FBBC05_0_75%,#EA4335_0)]" />
    </span>
  )
}

function Monogram({ name, tone }: { name: string; tone: 'green' | 'gold' }) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '·'
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full font-display text-lg font-medium',
        tone === 'gold' ? 'bg-gold-50 text-gold-700 ring-1 ring-gold-200' : 'bg-green-50 text-green-800 ring-1 ring-green-200',
      )}
    >
      {initial}
    </span>
  )
}

/**
 * One testimonial or Google review. Used in the slider and in the testimonials page grids.
 * Google reviews show the reviewer's name, photo and profile link as Google requires.
 */
export function TestimonialCard({ item, labels, className }: { item: Slide; labels: CardLabels; className?: string }) {
  const isGoogle = item.kind === 'google'
  const video = item.kind === 'testimonial' && item.youtubeId ? item.youtubeId : null
  const rating = item.rating
  const body = item.body?.trim() ?? ''

  return (
    <article
      className={cn(
        'relative flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-paper p-6 shadow-soft md:p-8',
        className,
      )}
    >
      {video && item.kind === 'testimonial' && (
        <YouTubeFacade
          id={video}
          className="mb-6"
          playLabel={format(labels.play, { title: format(labels.videoTitle, { name: item.name }) })}
          frameTitle={format(labels.frameTitle, { name: item.name })}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {typeof rating === 'number' && rating > 0 ? (
          <StarRating value={rating} size={17} label={format(labels.outOf, { rating })} className="[&_svg]:shrink-0" />
        ) : (
          <span />
        )}
        <SourceLabel kind={isGoogle ? 'google' : video ? 'video' : 'patient'} labels={labels} />
      </div>

      {body ? (
        <div className="relative mt-4 mb-7 pt-8">
          <span aria-hidden className="pointer-events-none absolute top-0 -left-0.5 h-9 overflow-hidden font-display text-[4.5rem] leading-[1] text-gold-400 select-none">
            “
          </span>
          <ExpandableQuote
            text={body}
            lang={item.lang}
            readMore={labels.readMore}
            readLess={labels.readLess}
            className="relative"
          />
        </div>
      ) : (
        <div className="mb-7" />
      )}

      <footer className="mt-auto flex items-center gap-3 border-t border-line pt-5">
        {isGoogle && item.photoUri ? (
          <Image
            src={item.photoUri}
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <Monogram name={item.name} tone={item.kind === 'testimonial' && item.brand === 'derma' ? 'gold' : 'green'} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">
            {isGoogle && item.authorUri ? (
              <a
                href={item.authorUri}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="hover:text-green-800 hover:underline"
                aria-label={format(labels.profile, { name: item.name })}
              >
                {item.name}
              </a>
            ) : (
              item.name
            )}
          </p>
          <p className="truncate text-sm text-muted">
            {isGoogle ? (
              <>
                {item.relativeTime}
                {item.uri && (
                  <>
                    {item.relativeTime && ' · '}
                    <a href={item.uri} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-line-strong underline-offset-2 hover:text-green-800">
                      {labels.readOnGoogle}
                    </a>
                  </>
                )}
              </>
            ) : (
              [item.city, item.brand !== 'both' ? labels.brand[item.brand] : null].filter(Boolean).join(' · ')
            )}
          </p>
        </div>
        {item.kind === 'testimonial' && item.isSample && <SampleMarker label={labels.sample} />}
      </footer>
    </article>
  )
}
