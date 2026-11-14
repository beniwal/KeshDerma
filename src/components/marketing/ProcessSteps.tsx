import { SectionHeading, Section, type Brand } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import type { Dictionary } from '@/i18n/dictionaries'

/**
 * The four-step treatment process (consultation → diagnosis → plan → follow-up).
 * Vertical timeline on phones, a horizontal one from tablet width.
 */
export function ProcessSteps({
  t,
  brand = 'both',
  tint = 'cream',
  id,
}: {
  t: Dictionary['pages']['shared']['process']
  brand?: Brand
  tint?: 'cream' | 'kesh' | 'derma' | 'none'
  id?: string
}) {
  const circleBg = { cream: 'bg-cream', kesh: 'bg-green-50', derma: 'bg-gold-50', none: 'bg-ivory' }[tint]
  const numeral = brand === 'kesh' ? 'text-green-700 border-green-200' : 'text-gold-700 border-gold-200'
  return (
    <Section tint={tint} id={id}>
      <SectionHeading eyebrow={t.eyebrow} title={t.title} lead={t.lead} brand={brand} />
      <ol className="relative mt-12 grid gap-9 md:mt-16 md:grid-cols-4 md:gap-8">
        <span
          aria-hidden
          className="absolute top-3 bottom-3 left-[1.6rem] w-px bg-line-strong/70 md:top-[1.75rem] md:right-[12%] md:bottom-auto md:left-[1.75rem] md:h-px md:w-auto"
        />
        {t.steps.map((s, i) => (
          <li key={s.title} className="relative pl-[4.75rem] md:pl-0">
            <span
              className={cn(
                'kd-numeral absolute top-0 left-0 flex size-[3.25rem] items-center justify-center rounded-full border text-2xl md:static md:size-14',
                circleBg,
                numeral,
              )}
            >
              {String(i + 1).padStart(2, '0')}
            </span>
            <h3 className="pt-1 text-[1.15rem] leading-snug font-semibold text-ink md:mt-6 md:pt-0">{s.title}</h3>
            <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}
