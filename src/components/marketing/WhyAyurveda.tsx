import { Leaf, Fingerprint, Feather, Layers, Sunrise, Stethoscope } from 'lucide-react'
import type { Dictionary } from '@/i18n/dictionaries'
import { BotanicalSprig } from '@/components/ui/brand'
import { LeafDivider } from '@/components/ui/primitives'

const ICONS = [Leaf, Fingerprint, Feather, Layers, Sunrise, Stethoscope]

/** Dark green "Why Ayurveda" benefits band. */
export function WhyAyurveda({ t }: { t: Dictionary['pages']['shared']['why'] }) {
  return (
    <section className="relative overflow-hidden bg-green-950 py-16 text-white md:py-24">
      <div aria-hidden className="pointer-events-none absolute -top-32 -left-32 size-[30rem] rounded-full bg-green-700/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-24 -bottom-40 size-[26rem] rounded-full bg-gold-500/15 blur-3xl" />
      <BotanicalSprig className="absolute top-10 -right-8 h-[24rem] rotate-[18deg] text-white/[0.05]" />
      <div className="kd-container relative">
        <div className="max-w-2xl">
          <p className="kd-eyebrow text-gold-400">{t.eyebrow}</p>
          <h2 className="mt-3 text-[2.1rem] leading-[1.08] font-medium text-white sm:text-[2.6rem] md:text-5xl">{t.title}</h2>
          <LeafDivider tone="light" className="mt-5" />
          <p className="mt-5 text-[1.05rem] leading-relaxed text-white/75 md:text-lg">{t.lead}</p>
        </div>
        <ul className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
          {t.items.map((item, i) => {
            const Icon = ICONS[i % ICONS.length]
            return (
              <li key={item.title} className="bg-green-950/90 p-6 md:p-8">
                <span className="flex size-11 items-center justify-center rounded-full border border-gold-400/40 text-gold-400">
                  <Icon className="size-5" aria-hidden strokeWidth={1.6} />
                </span>
                <h3 className="mt-5 text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 leading-relaxed text-white/70">{item.text}</p>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
