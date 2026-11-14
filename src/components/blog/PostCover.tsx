import Image from 'next/image'
import { Emblem, BotanicalSprig } from '@/components/ui/brand'
import { cn } from '@/components/ui/cn'
import { hashString, type BlogBrand } from '@/lib/blog/listing'

const gradients: Record<BlogBrand, string> = {
  kesh: 'linear-gradient(135deg, #062a12 0%, #14502a 48%, #2e7838 100%)',
  derma: 'linear-gradient(135deg, #4d3405 0%, #7a5208 45%, #a87818 100%)',
  both: 'linear-gradient(135deg, #062a12 0%, #14502a 52%, #8e6210 100%)',
}

const glows: Record<BlogBrand, string> = {
  kesh: 'radial-gradient(circle at 78% 18%, rgb(214 174 78 / 0.28), transparent 46%)',
  derma: 'radial-gradient(circle at 78% 18%, rgb(251 245 230 / 0.30), transparent 48%)',
  both: 'radial-gradient(circle at 80% 16%, rgb(214 174 78 / 0.34), transparent 50%)',
}

/**
 * Post cover. Uses the uploaded image when there is one; otherwise draws an on-brand cover
 * (sub-brand gradient, emblem, botanical sprig and the category), varied per post so a grid
 * of generated covers does not look repetitive. No stock photos.
 */
export function PostCover({
  src,
  alt,
  seed,
  brand,
  category,
  size = 'card',
  priority,
  className,
}: {
  src?: string | null
  alt?: string | null
  /** Usually the slug: decides the sprig placement. */
  seed: string
  brand: BlogBrand
  category?: string
  size?: 'card' | 'featured' | 'hero'
  priority?: boolean
  className?: string
}) {
  const ratio = size === 'hero' ? 'aspect-[16/9] md:aspect-[21/9]' : size === 'featured' ? 'aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[22rem]' : 'aspect-[16/10]'
  const sizes = size === 'card' ? '(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw' : '(min-width: 1024px) 760px, 100vw'

  if (src) {
    return (
      <div className={cn('relative overflow-hidden bg-cream', ratio, className)}>
        <Image src={src} alt={alt ?? ''} fill sizes={sizes} priority={priority} className="object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
      </div>
    )
  }

  const h = hashString(seed)
  const flip = h % 2 === 0
  const rotate = (h % 5) * 7 - 14
  const top = 8 + (h % 4) * 6
  const emblem = size === 'card' ? 54 : size === 'featured' ? 76 : 84

  return (
    <div
      role="img"
      aria-label={category ?? undefined}
      aria-hidden={category ? undefined : true}
      className={cn('relative isolate overflow-hidden text-white', ratio, className)}
      style={{ backgroundImage: `${glows[brand]}, ${gradients[brand]}` }}
    >
      {/* Thin editorial frame */}
      <div aria-hidden className="absolute inset-3 rounded-[0.9rem] border border-white/15 md:inset-4" />
      {/* Concentric rings echoing the emblem */}
      <svg aria-hidden viewBox="0 0 200 200" className={cn('absolute -bottom-16 size-64 text-white/10 md:size-80', flip ? '-left-10' : '-right-10')} fill="none">
        {[96, 78, 60].map((r) => (
          <circle key={r} cx="100" cy="100" r={r} stroke="currentColor" strokeWidth="0.8" />
        ))}
      </svg>
      {/* Position and rotation vary per post. */}
      <div
        aria-hidden
        className={cn('absolute h-[125%]', flip ? 'right-[6%]' : 'left-[6%]')}
        style={{ top: `-${top}%`, transform: `rotate(${flip ? rotate : -rotate}deg)` }}
      >
        <BotanicalSprig className="h-full w-auto text-gold-200/20 transition-transform duration-700 group-hover:scale-[1.04]" />
      </div>
      <div className={cn('absolute inset-0 flex flex-col justify-end p-6 md:p-8', size === 'hero' && 'md:p-12', flip ? 'items-start' : 'items-end text-right')}>
        <span className="rounded-full bg-ivory p-1.5 shadow-[0_8px_30px_-10px_rgb(0_0_0/0.5)] ring-1 ring-gold-400/60">
          <Emblem size={emblem} />
        </span>
        {category && (
          <span className={cn('kd-eyebrow mt-4 flex items-center gap-2 text-white/85', !flip && 'flex-row-reverse')}>
            <span aria-hidden className="h-px w-6 bg-gold-400" />
            {category}
          </span>
        )}
      </div>
    </div>
  )
}
