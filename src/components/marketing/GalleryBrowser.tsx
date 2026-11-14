'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'
import { format } from '@/i18n/translate'
import { cn } from '@/components/ui/cn'

export type GalleryItem = {
  id: string
  src: string
  width: number
  height: number
  alt: string
  caption: string
  album: string
}

export type GalleryLabels = {
  all: string
  filterLabel: string
  open: string
  close: string
  prev: string
  next: string
  counter: string
  dialogLabel: string
  albums: Record<string, string>
}

/**
 * Masonry photo grid with an album filter and an accessible lightbox (native <dialog>:
 * focus is trapped and restored, Esc closes, arrow keys and swipes move between photos).
 * Filtering happens on the client, so the page stays fully static.
 */
export function GalleryBrowser({ items, labels }: { items: GalleryItem[]; labels: GalleryLabels }) {
  const [album, setAlbum] = useState<string>('all')
  const [index, setIndex] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const touchX = useRef<number | null>(null)

  const albums = useMemo(() => [...new Set(items.map((i) => i.album))], [items])
  const visible = useMemo(() => (album === 'all' ? items : items.filter((i) => i.album === album)), [items, album])
  const current = index != null ? visible[index] : null

  const close = useCallback(() => dialog.current?.close(), [])
  const step = useCallback(
    (delta: number) => setIndex((i) => (i == null || !visible.length ? i : (i + delta + visible.length) % visible.length)),
    [visible.length],
  )

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (index != null && !d.open) d.showModal()
  }, [index])

  function open(i: number, el: HTMLButtonElement) {
    opener.current = el
    setIndex(i)
  }

  return (
    <div>
      {albums.length > 1 && (
        <div role="group" aria-label={labels.filterLabel} className="kd-scroll-x -mx-1 mb-8 gap-2 px-1 pb-1">
          {['all', ...albums].map((a) => {
            const active = album === a
            return (
              <button
                key={a}
                type="button"
                aria-pressed={active}
                onClick={() => setAlbum(a)}
                className={cn(
                  'h-10 rounded-full border px-5 text-sm font-semibold transition-colors',
                  active ? 'border-green-900 bg-green-900 text-white' : 'border-line bg-paper text-ink/80 hover:border-green-700 hover:text-green-900',
                )}
              >
                {a === 'all' ? labels.all : (labels.albums[a] ?? a)}
                <span className={cn('ml-2 text-xs', active ? 'text-white/70' : 'text-subtle')}>
                  {a === 'all' ? items.length : items.filter((i) => i.album === a).length}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>li]:mb-4">
        {visible.map((it, i) => (
          <li key={it.id} className="break-inside-avoid">
            <figure>
              <button
                type="button"
                onClick={(e) => open(i, e.currentTarget)}
                aria-label={format(labels.open, { n: i + 1, total: visible.length }) + (it.alt ? `: ${it.alt}` : '')}
                className="group relative block w-full overflow-hidden rounded-[var(--radius-card)] border border-line bg-cream"
              >
                <Image
                  src={it.src}
                  alt={it.alt}
                  width={it.width}
                  height={it.height}
                  sizes="(min-width: 1024px) 24rem, (min-width: 640px) 50vw, 100vw"
                  className="h-auto w-full transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <span
                  aria-hidden
                  className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-white/90 text-green-900 opacity-0 shadow-soft transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  <Expand className="size-4" />
                </span>
              </button>
              {it.caption && <figcaption className="mt-2 px-1 text-[0.85rem] leading-snug text-muted">{it.caption}</figcaption>}
            </figure>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        aria-label={labels.dialogLabel}
        onClose={() => {
          setIndex(null)
          opener.current?.focus()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') step(1)
          if (e.key === 'ArrowLeft') step(-1)
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close()
        }}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 backdrop:bg-green-950/90 backdrop:backdrop-blur-sm"
      >
        {current && (
          <div
            className="flex h-full flex-col text-white"
            onClick={(e) => {
              if (e.target === e.currentTarget) close()
            }}
            onTouchStart={(e) => (touchX.current = e.touches[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              const start = touchX.current
              const end = e.changedTouches[0]?.clientX
              touchX.current = null
              if (start == null || end == null || Math.abs(end - start) < 40) return
              step(end < start ? 1 : -1)
            }}
          >
            <div className="flex items-center justify-between gap-4 px-4 py-3 md:px-6">
              <p className="text-sm font-medium text-white/80 tabular-nums" aria-live="polite">
                {format(labels.counter, { n: (index ?? 0) + 1, total: visible.length })}
              </p>
              <button
                type="button"
                onClick={close}
                aria-label={labels.close}
                autoFocus
                className="flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <X className="size-5" />
              </button>
            </div>
            <div
              className="relative flex min-h-0 flex-1 items-center justify-center px-4 md:px-20"
              onClick={(e) => {
                if (e.target === e.currentTarget) close()
              }}
            >
              <Image
                key={current.id}
                src={current.src}
                alt={current.alt}
                width={current.width}
                height={current.height}
                sizes="100vw"
                className="h-auto max-h-full w-auto max-w-full rounded-xl object-contain motion-safe:animate-fade-up"
              />
              {visible.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label={labels.prev}
                    className="absolute left-2 flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 md:left-6 md:size-12"
                  >
                    <ChevronLeft className="size-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    aria-label={labels.next}
                    className="absolute right-2 flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 md:right-6 md:size-12"
                  >
                    <ChevronRight className="size-6" />
                  </button>
                </>
              )}
            </div>
            <div className="min-h-16 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-center md:px-6">
              {current.caption && <p className="mx-auto max-w-2xl text-[0.95rem] leading-relaxed text-white/85">{current.caption}</p>}
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
