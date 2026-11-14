'use client'
import Image from 'next/image'
import { useState } from 'react'
import { youTubeEmbedUrl, youTubeThumbnail } from '@/lib/reviews/youtube'
import { cn } from '@/components/ui/cn'

/**
 * Lightweight YouTube embed: shows the thumbnail and a play button, and only loads the
 * privacy-enhanced (youtube-nocookie) player after the visitor asks for it.
 */
export function YouTubeFacade({
  id,
  playLabel,
  frameTitle,
  className,
  sizes = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 90vw',
}: {
  id: string
  playLabel: string
  frameTitle: string
  className?: string
  sizes?: string
}) {
  const [playing, setPlaying] = useState(false)
  return (
    <div className={cn('relative aspect-video overflow-hidden rounded-2xl bg-green-950', className)}>
      {playing ? (
        <iframe
          src={youTubeEmbedUrl(id)}
          title={frameTitle}
          className="absolute inset-0 size-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={playLabel}
          className="group/play absolute inset-0 block size-full cursor-pointer"
        >
          <Image
            src={youTubeThumbnail(id)}
            alt=""
            fill
            sizes={sizes}
            className="object-cover opacity-90 transition duration-500 group-hover/play:scale-[1.03] group-hover/play:opacity-100"
          />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-green-950/70 via-green-950/10 to-transparent" />
          <span
            aria-hidden
            className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 shadow-lift transition-transform duration-300 group-hover/play:scale-105"
          >
            <svg viewBox="0 0 24 24" className="ml-1 size-6 fill-green-800">
              <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" />
            </svg>
          </span>
        </button>
      )}
    </div>
  )
}
