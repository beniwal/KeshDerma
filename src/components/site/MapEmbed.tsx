'use client'
import { useState } from 'react'
import { MapPin, Navigation } from 'lucide-react'
import { cn } from '@/components/ui/cn'

/**
 * Click-to-load Google Map. Until the visitor taps, only a lightweight drawn facade is shown, so
 * no third-party request is made (privacy and speed). "Get directions" always opens Google Maps.
 */
export function MapEmbed({
  lat,
  lng,
  mapUrl,
  address,
  labels,
  className,
  heightClass = 'h-72 md:h-80',
}: {
  lat: number
  lng: number
  mapUrl: string
  /** One-line address shown on the facade. */
  address?: string
  labels: { title: string; load: string; note: string; directions: string; external?: string }
  className?: string
  heightClass?: string
}) {
  const [loaded, setLoaded] = useState(false)
  const src = `https://www.google.com/maps?q=${lat},${lng}&z=16&output=embed`

  return (
    <div className={cn('overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper', className)}>
      <div className={cn('relative', heightClass)}>
        {loaded ? (
          <iframe
            src={src}
            title={labels.title}
            className="absolute inset-0 size-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setLoaded(true)}
            className="group absolute inset-0 flex size-full flex-col items-center justify-center overflow-hidden bg-[#eef1e8] text-left focus-visible:outline-offset-[-4px]"
          >
            <MapArt />
            <span className="relative flex flex-col items-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-green-800 text-white shadow-lift ring-8 ring-green-800/15 transition-transform duration-300 group-hover:-translate-y-1">
                <MapPin aria-hidden className="size-6" strokeWidth={1.8} />
              </span>
              <span className="mt-1 h-1.5 w-6 rounded-full bg-green-950/20 blur-[2px]" aria-hidden />
            </span>
            <span className="relative mt-4 inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white/95 px-5 text-sm font-semibold text-green-900 shadow-soft transition-colors group-hover:border-green-700">
              {labels.load}
            </span>
            <span className="relative mt-2 px-6 text-center text-xs text-muted">{labels.note}</span>
          </button>
        )}
      </div>
      <div className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        {address && <p className="text-[0.9rem] leading-snug text-ink/80">{address}</p>}
        <a
          href={mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-green-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-green-800 sm:self-auto"
        >
          <Navigation aria-hidden className="size-4" />
          {labels.directions}
          {labels.external && <span className="sr-only"> {labels.external}</span>}
        </a>
      </div>
    </div>
  )
}

/** Abstract street-map drawing for the facade (no image request). */
function MapArt() {
  return (
    <svg aria-hidden className="absolute inset-0 size-full" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
      <rect width="400" height="300" fill="#eef1e8" />
      {/* parks */}
      <path d="M-10 210 C 40 190 80 230 130 215 L 150 310 L -10 310 Z" fill="#dbe8d2" />
      <circle cx="330" cy="60" r="46" fill="#dbe8d2" />
      {/* river */}
      <path d="M-10 70 C 60 40 120 110 200 80 S 330 20 410 50" fill="none" stroke="#d3e2ea" strokeWidth="16" strokeLinecap="round" />
      {/* blocks */}
      <g fill="#f8f7f1" stroke="#e3e0d4" strokeWidth="1">
        <rect x="40" y="110" width="70" height="50" rx="4" />
        <rect x="125" y="120" width="55" height="70" rx="4" />
        <rect x="230" y="130" width="70" height="45" rx="4" />
        <rect x="310" y="125" width="60" height="60" rx="4" />
        <rect x="215" y="200" width="60" height="60" rx="4" />
        <rect x="290" y="205" width="90" height="50" rx="4" />
        <rect x="160" y="225" width="40" height="40" rx="4" />
      </g>
      {/* roads */}
      <g fill="none" stroke="#ffffff" strokeLinecap="round">
        <path d="M-10 185 L 410 170" strokeWidth="12" />
        <path d="M200 -10 L 205 310" strokeWidth="10" />
        <path d="M-10 105 L 410 115" strokeWidth="6" />
        <path d="M120 -10 C 115 120 120 200 140 310" strokeWidth="6" />
        <path d="M300 -10 L 285 310" strokeWidth="6" />
      </g>
      <g fill="none" stroke="#d9c58f" strokeLinecap="round" strokeDasharray="1 0">
        <path d="M-10 185 L 410 170" strokeWidth="2" opacity="0.7" />
      </g>
    </svg>
  )
}
