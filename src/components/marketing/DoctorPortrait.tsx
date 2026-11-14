import Image from 'next/image'
import { Emblem, BotanicalSprig } from '@/components/ui/brand'
import { cn } from '@/components/ui/cn'
import { initialsOf } from './links'

/**
 * The doctor's photo, or (until one is uploaded) an editorial monogram: deep green arch,
 * gold hairline ring, serif initials and the emblem as a seal.
 */
export function DoctorPortrait({
  name,
  photoUrl,
  caption,
  className,
  priority,
}: {
  name: string
  photoUrl?: string | null
  /** Small text shown under the monogram when there is no photo. */
  caption?: string
  className?: string
  priority?: boolean
}) {
  if (photoUrl) {
    return (
      <div className={cn('relative aspect-[4/5] overflow-hidden rounded-t-[999px] rounded-b-[var(--radius-card)] border border-line bg-cream', className)}>
        <Image src={photoUrl} alt={name} fill sizes="(min-width: 1024px) 28rem, 90vw" className="object-cover" priority={priority} />
      </div>
    )
  }
  const initials = initialsOf(name) || 'Dr'
  return (
    <figure className={cn('relative', className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-t-[999px] rounded-b-[var(--radius-card)] bg-[radial-gradient(120%_80%_at_50%_0%,var(--color-green-700)_0%,var(--color-green-900)_55%,var(--color-green-950)_100%)]">
        <BotanicalSprig className="absolute -bottom-10 -left-8 h-[70%] -rotate-12 text-white/[0.07]" />
        <BotanicalSprig className="absolute -right-10 -bottom-16 h-[60%] rotate-[20deg] text-gold-400/[0.12]" />
        <div aria-hidden className="absolute inset-x-[12%] top-[14%] aspect-square rounded-full border border-gold-400/50" />
        <div aria-hidden className="absolute inset-x-[16%] top-[17%] aspect-square rounded-full border border-gold-400/20" />
        <div className="absolute inset-x-0 top-[14%] flex aspect-square items-center justify-center">
          <span className="font-display text-[clamp(4.5rem,18vw,7.5rem)] leading-none font-light tracking-[0.02em] text-gold-200" lang="en">
            {initials}
          </span>
        </div>
        <div className="absolute inset-x-0 bottom-[9%] flex flex-col items-center gap-3">
          <span className="rounded-full bg-white p-1.5 shadow-lift">
            <Emblem size={46} />
          </span>
          {caption && <span className="px-6 text-center text-[0.72rem] font-semibold tracking-[0.18em] text-white/60 uppercase">{caption}</span>}
        </div>
      </div>
      <figcaption className="sr-only">{name}</figcaption>
    </figure>
  )
}
