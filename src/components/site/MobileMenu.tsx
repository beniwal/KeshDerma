'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Menu, X, CalendarDays } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { LeafDivider } from '@/components/ui/primitives'

type Item = { key: string; href: string; label: string; brand?: 'kesh' | 'derma' }

/** Slide-in menu for phones and tablets, built on the native <dialog> element. */
export function MobileMenu({
  items,
  bookHref,
  labels,
}: {
  items: Item[]
  bookHref: string
  labels: { open: string; close: string; menu: string; book: string; tagline: string }
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={labels.open}
        aria-haspopup="dialog"
        className="flex size-10 items-center justify-center rounded-full border border-line bg-white text-green-900 xl:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) setOpen(false)
        }}
        aria-label={labels.menu}
        className="m-0 ml-auto h-dvh max-h-none w-full max-w-sm bg-ivory p-0 backdrop:bg-green-950/40 backdrop:backdrop-blur-sm open:animate-[fade-up_0.25s_ease-out]"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <span className="kd-eyebrow text-gold-700">{labels.menu}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={labels.close}
              className="flex size-10 items-center justify-center rounded-full border border-line bg-white"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-5 py-4" aria-label={labels.menu}>
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 py-3.5 text-[1.05rem] font-medium text-ink"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'size-1.5 rounded-full',
                        item.brand === 'kesh' ? 'bg-green-600' : item.brand === 'derma' ? 'bg-gold-500' : 'bg-line-strong',
                      )}
                    />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-4 border-t border-line bg-white px-5 py-5">
            <Link
              href={bookHref}
              onClick={() => setOpen(false)}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-green-700 font-semibold text-white"
            >
              <CalendarDays className="size-4" aria-hidden />
              {labels.book}
            </Link>
            <LeafDivider className="justify-center" />
            <p className="text-center text-sm text-muted">{labels.tagline}</p>
          </div>
        </div>
      </dialog>
    </>
  )
}
