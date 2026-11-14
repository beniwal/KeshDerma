import Image from 'next/image'
import { Sparkles, Wind } from 'lucide-react'
import { BotanicalSprig } from '@/components/ui/brand'

/**
 * Hero artwork without photography: the emblem on a white seal, a slowly turning ring of words,
 * concentric hairlines and two floating cards for the Kesh (hair) and Derma (skin) lines.
 */
export function HeroComposition({
  ringText,
  keshLabel,
  dermaLabel,
  keshSub,
  dermaSub,
  doshas,
}: {
  ringText: string
  keshLabel: string
  dermaLabel: string
  keshSub: string
  dermaSub: string
  doshas: string
}) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[22rem] sm:max-w-[26rem] lg:max-w-[31rem]" aria-hidden>
      {/* soft disc and rings */}
      <div className="absolute inset-[4%] rounded-full bg-[radial-gradient(circle_at_30%_25%,var(--color-green-50)_0%,var(--color-ivory)_45%,var(--color-gold-50)_100%)]" />
      <div className="absolute inset-[4%] rounded-full border border-gold-200" />
      <div className="absolute inset-[13%] rounded-full border border-dashed border-line-strong/70" />
      <BotanicalSprig className="absolute top-[2%] -left-[6%] h-[60%] -rotate-[28deg] text-green-700/15" />
      <BotanicalSprig className="absolute -right-[4%] bottom-[2%] h-[52%] rotate-[150deg] text-gold-500/20" />

      {/* rotating ring of words */}
      <svg viewBox="0 0 400 400" className="absolute inset-[6%] size-[88%] motion-safe:animate-[spin_90s_linear_infinite]">
        <defs>
          <path id="kd-hero-ring" d="M200,200 m-168,0 a168,168 0 1,1 336,0 a168,168 0 1,1 -336,0" />
        </defs>
        <text className="fill-green-900/55 font-sans text-[13px] font-semibold tracking-[0.32em]" lang="en">
          <textPath href="#kd-hero-ring" startOffset="0" textLength={1050} lengthAdjust="spacing">
            {ringText}
          </textPath>
        </text>
      </svg>

      {/* emblem seal */}
      <div className="absolute inset-[23%] flex items-center justify-center rounded-full bg-white shadow-[0_30px_60px_-30px_rgb(11_61_27/0.45),0_0_0_10px_rgb(255_255_255/0.6)]">
        <Image src="/brand/emblem-512.webp" alt="" width={512} height={512} priority sizes="(min-width: 1024px) 15rem, 50vw" className="h-auto w-[78%]" />
      </div>

      {/* floating cards */}
      <div className="absolute top-[9%] -left-[2%] flex items-center gap-3 rounded-2xl border border-green-200 bg-white/95 py-2.5 pr-4 pl-2.5 shadow-lift backdrop-blur sm:top-[12%] sm:-left-[6%]">
        <span className="flex size-9 items-center justify-center rounded-full bg-green-700 text-white">
          <Wind className="size-4" strokeWidth={1.8} />
        </span>
        <span className="leading-tight">
          <span className="block font-display text-[1.05rem] font-semibold text-green-900" lang="en">
            {keshSub}
          </span>
          <span className="block text-[0.72rem] font-medium text-muted">{keshLabel}</span>
        </span>
      </div>
      <div className="absolute -right-[2%] bottom-[16%] flex items-center gap-3 rounded-2xl border border-gold-200 bg-white/95 py-2.5 pr-4 pl-2.5 shadow-lift backdrop-blur sm:-right-[5%]">
        <span className="flex size-9 items-center justify-center rounded-full bg-gold-500 text-green-950">
          <Sparkles className="size-4" strokeWidth={1.8} />
        </span>
        <span className="leading-tight">
          <span className="block font-display text-[1.05rem] font-semibold text-gold-700" lang="en">
            {dermaSub}
          </span>
          <span className="block text-[0.72rem] font-medium text-muted">{dermaLabel}</span>
        </span>
      </div>
      <div className="absolute bottom-[3%] left-[10%] rounded-full border border-line bg-white/95 px-4 py-1.5 text-[0.78rem] font-semibold tracking-[0.08em] text-green-900 shadow-soft">
        {doshas}
      </div>
    </div>
  )
}
