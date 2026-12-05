import Image from 'next/image'
import { cn } from './cn'

/** The circular emblem (two faces, hair follicle, leaf) cropped from the logo. */
export function Emblem({ size = 44, className, priority }: { size?: number; className?: string; priority?: boolean }) {
  return (
    <Image
      src="/brand/emblem.png"
      alt=""
      width={size}
      height={size}
      priority={priority}
      className={cn('shrink-0 select-none', className)}
    />
  )
}

/**
 * Live-text wordmark: "Kesh" in forest green, "Derma" in antique gold, "CLINIC" tracked below.
 * Text (not an image) keeps it sharp at every size and works on any background.
 */
export function Wordmark({
  className,
  size = 'md',
  inverted = false,
  showClinic = true,
}: {
  className?: string
  size?: 'sm' | 'md' | 'header' | 'lg'
  inverted?: boolean
  showClinic?: boolean
}) {
  const text = { sm: 'text-[1.3rem]', md: 'text-[1.6rem]', header: 'text-[2.05rem]', lg: 'text-[2.4rem]' }[size]
  return (
    <span className={cn('inline-flex flex-col leading-none', className)}>
      <span className={cn('font-display font-semibold tracking-[-0.005em]', text)} lang="en">
        <span className={inverted ? 'text-white' : 'text-green-900'}>Kesh</span>
        <span className={inverted ? 'text-gold-400' : 'text-gold-600'}>Derma</span>
      </span>
      {showClinic && (
        <span
          className={cn(
            'mt-1 font-semibold uppercase tracking-[0.5em]',
            size === 'header' || size === 'lg' ? 'text-[0.68rem]' : 'text-[0.56rem]',
            inverted ? 'text-white/70' : 'text-green-900/80',
          )}
          lang="en"
        >
          Clinic
        </span>
      )}
    </span>
  )
}

/** Decorative botanical sprig for section backgrounds (pure SVG, no image request). */
export function BotanicalSprig({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 320" className={cn('pointer-events-none select-none', className)} aria-hidden fill="none">
      <path d="M100 318 C 98 240 102 160 100 20" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      {[40, 80, 120, 160, 200, 240].map((y, i) => (
        <g key={y} opacity={0.9 - i * 0.08}>
          <path
            d={`M100 ${y + 20} C 78 ${y + 18} 58 ${y + 2} 52 ${y - 22} C 76 ${y - 20} 96 ${y - 2} 100 ${y + 20} Z`}
            fill="currentColor"
            opacity="0.85"
          />
          <path
            d={`M100 ${y + 40} C 122 ${y + 38} 142 ${y + 22} 148 ${y - 2} C 124 ${y} 104 ${y + 18} 100 ${y + 40} Z`}
            fill="currentColor"
            opacity="0.6"
          />
        </g>
      ))}
      <path d="M100 22 C 92 12 92 4 100 0 C 108 4 108 12 100 22 Z" fill="currentColor" />
    </svg>
  )
}
