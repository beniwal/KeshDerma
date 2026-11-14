'use client'
import Link from 'next/link'
import { Phone, CalendarDays } from 'lucide-react'
import { WhatsAppIcon } from '@/components/ui/brand-icons'

/**
 * Builds a WhatsApp link with the current page's topic at click time, e.g.
 * "Hello… I would like to know about: Acne Treatment". Rendering stays static (no hydration
 * mismatch); the href is refined on pointer down.
 */
function makeTopicRefiner(base: string, defaultText: string, topicLabel: string) {
  return (e: React.PointerEvent<HTMLAnchorElement> | React.MouseEvent<HTMLAnchorElement>) => {
    const h1 = document.querySelector('main h1')?.textContent?.trim()
    const text = h1 && h1.length < 90 ? `${defaultText}\n${topicLabel}: ${h1}` : defaultText
    e.currentTarget.href = `${base}?text=${encodeURIComponent(text)}`
  }
}

type Props = {
  waBase: string
  waText: string
  topicLabel: string
  tel: string
  bookHref: string
  labels: { call: string; whatsapp: string; book: string; waAria: string; callAria: string }
}

/** Fixed bottom bar on phones: Call · WhatsApp · Book. */
export function MobileActionBar({ waBase, waText, topicLabel, tel, bookHref, labels }: Props) {
  const refine = makeTopicRefiner(waBase, waText, topicLabel)
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <div className="grid grid-cols-[1fr_1fr_1.35fr] gap-2 px-3 py-2.5">
        <a
          href={tel}
          aria-label={labels.callAria}
          className="flex h-12 items-center justify-center gap-2 rounded-full border border-line text-[0.95rem] font-semibold text-green-900"
        >
          <Phone className="size-[18px]" aria-hidden />
          {labels.call}
        </a>
        <a
          href={`${waBase}?text=${encodeURIComponent(waText)}`}
          onPointerDown={refine}
          onClick={refine}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={labels.waAria}
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#1fa855] text-[0.95rem] font-semibold text-white"
        >
          <WhatsAppIcon size={19} />
          {labels.whatsapp}
        </a>
        <Link
          href={bookHref}
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-green-800 text-[0.95rem] font-semibold text-white"
        >
          <CalendarDays className="size-[18px]" aria-hidden />
          {labels.book}
        </Link>
      </div>
    </div>
  )
}

/** Floating WhatsApp and Call buttons on tablets and desktops. */
export function FloatingContact({ waBase, waText, topicLabel, tel, labels }: Omit<Props, 'bookHref'>) {
  const refine = makeTopicRefiner(waBase, waText, topicLabel)
  return (
    <div className="fixed right-5 bottom-6 z-40 hidden flex-col items-end gap-3 md:flex">
      <a
        href={tel}
        aria-label={labels.callAria}
        className="flex size-12 items-center justify-center rounded-full border border-line bg-white text-green-900 shadow-lift transition-transform hover:-translate-y-0.5"
      >
        <Phone className="size-5" aria-hidden />
      </a>
      <a
        href={`${waBase}?text=${encodeURIComponent(waText)}`}
        onPointerDown={refine}
        onClick={refine}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={labels.waAria}
        className="group flex h-14 items-center gap-2.5 rounded-full bg-[#1fa855] pr-5 pl-4 font-semibold text-white shadow-lift transition-transform hover:-translate-y-0.5"
      >
        <WhatsAppIcon size={24} />
        <span className="text-[0.95rem]">{labels.whatsapp}</span>
      </a>
    </div>
  )
}
