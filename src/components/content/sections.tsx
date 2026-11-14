import type { ReactNode } from 'react'
import Link from 'next/link'
import { CircleAlert, CircleCheck, CircleX, Clock3, Info, Languages, Leaf, ShieldCheck, TriangleAlert } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { contentPath, type Brand, type ContentBody, type ContentCard } from '@/lib/data/content'
import { BotanicalSprig } from '@/components/ui/brand'
import { DashList, LeafDivider, PillBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { FaqList } from '@/components/marketing/FaqList'
import { ContentCardLink } from './ContentCardLink'
import { ContentIcon } from './icons'

/*
 * Building blocks of the condition and treatment templates. All are server components that take
 * already-translated labels, so the same blocks render English or Hindi copy.
 */

const tone = {
  kesh: { text: 'text-green-700', soft: 'bg-green-50', border: 'border-green-200', numeral: 'text-green-700', dot: 'bg-green-700', tint: 'kesh' as const },
  derma: { text: 'text-gold-700', soft: 'bg-gold-50', border: 'border-gold-200', numeral: 'text-gold-600', dot: 'bg-gold-500', tint: 'derma' as const },
  both: { text: 'text-green-800', soft: 'bg-cream', border: 'border-line', numeral: 'text-gold-600', dot: 'bg-gold-500', tint: 'cream' as const },
}

// ----------------------------------------------------------------------------- notices

/** Shown on /hi pages that fall back to the English version. */
export function EnglishOnlyNotice({ text }: { text: string }) {
  return (
    <div role="note" className="border-b border-gold-200 bg-gold-50">
      <p className="kd-container flex items-start gap-3 py-3 text-sm text-gold-800">
        <Languages aria-hidden className="mt-0.5 size-4 shrink-0" />
        {text}
      </p>
    </div>
  )
}

/** Placeholder while a page's URL data resolves on client navigation (prerendered pages never show it). */
export function ContentPageSkeleton() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="border-b border-line/70 bg-[linear-gradient(180deg,var(--color-cream)_0%,var(--color-ivory)_100%)]">
        <div className="kd-container grid gap-10 pt-6 pb-14 md:pb-20 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="h-4 w-48 rounded-full bg-line/70" />
            <div className="mt-12 h-3 w-32 rounded-full bg-line/70" />
            <div className="mt-5 h-12 w-full rounded-xl bg-line/60" />
            <div className="mt-3 h-12 w-3/4 rounded-xl bg-line/60" />
            <div className="mt-8 h-4 w-full rounded-full bg-line/50" />
            <div className="mt-2 h-4 w-5/6 rounded-full bg-line/50" />
            <div className="mt-8 flex gap-3">
              <div className="h-13 w-48 rounded-full bg-line/70" />
              <div className="h-13 w-40 rounded-full bg-line/50" />
            </div>
          </div>
          <div className="hidden h-80 rounded-[var(--radius-card)] bg-paper/80 lg:col-span-5 lg:block" />
        </div>
      </div>
      <div className="kd-container grid gap-6 py-16 md:grid-cols-2">
        <div className="h-64 rounded-[var(--radius-card)] bg-cream" />
        <div className="h-64 rounded-[var(--radius-card)] bg-cream" />
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- hero aside

/** "At a glance" card next to the hero: icon, Ayurvedic name, facts and jump links. */
export function GlanceCard({
  brand,
  icon,
  label,
  brandLabel,
  facts,
  jumpLabel,
  jumps,
}: {
  brand: Brand
  icon: string | null
  label: string
  brandLabel: string
  facts: { label: string; value: ReactNode; display?: boolean }[]
  jumpLabel: string
  jumps: { id: string; label: string }[]
}) {
  const tn = tone[brand]
  return (
    <aside className="relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper/90 p-6 shadow-soft backdrop-blur md:p-8">
      <div className="flex items-center gap-4">
        <span className={cn('flex size-14 shrink-0 items-center justify-center rounded-full border', tn.border, tn.soft, tn.text)}>
          <ContentIcon name={icon} className="size-6" />
        </span>
        <div>
          <p className={cn('kd-eyebrow', tn.text)}>{brandLabel}</p>
          <p className="mt-1 text-sm text-muted">{label}</p>
        </div>
      </div>
      {facts.length > 0 && (
        <dl className="mt-6 divide-y divide-line border-y border-line">
          {facts.map((f) => (
            <div key={f.label} className="flex flex-col gap-1 py-4">
              <dt className="kd-eyebrow text-subtle">{f.label}</dt>
              <dd className={f.display ? 'font-display text-[1.7rem] leading-tight text-green-950 italic [&:lang(hi)]:not-italic' : 'leading-snug text-ink'}>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {jumps.length > 0 && (
        <nav aria-label={jumpLabel} className="mt-6">
          <p className="kd-eyebrow mb-3 text-subtle">{jumpLabel}</p>
          <ul className="flex flex-wrap gap-2">
            {jumps.map((j) => (
              <li key={j.id}>
                <a
                  href={`#${j.id}`}
                  className="inline-flex h-8 items-center rounded-full border border-line bg-ivory px-3.5 text-[0.82rem] font-medium text-ink/80 transition-colors hover:border-green-700 hover:text-green-900"
                >
                  {j.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </aside>
  )
}

// ----------------------------------------------------------------------------- prose sections

/** Heading on the left, paragraphs on the right (stacks on phones). */
export function ProseSection({
  id,
  eyebrow,
  title,
  paragraphs,
  brand,
  aside,
  tint,
}: {
  id: string
  eyebrow: string
  title: string
  paragraphs: string[]
  brand: Brand
  aside?: ReactNode
  tint?: 'cream' | 'none'
}) {
  if (!paragraphs.length && !aside) return null
  return (
    <Section id={id} tint={tint}>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <SectionHeading eyebrow={eyebrow} title={title} brand={brand} divider titleClassName="md:text-[2.75rem]" />
        </div>
        <div className="space-y-10 lg:col-span-8">
          {paragraphs.length > 0 && (
            <div className="kd-prose max-w-3xl text-ink/85">
              {paragraphs.map((p, i) => (
                <p key={i} className={i === 0 ? 'font-display text-[1.45rem] leading-[1.5] text-green-950 md:text-[1.6rem]' : undefined}>
                  {p}
                </p>
              ))}
            </div>
          )}
          {aside}
        </div>
      </div>
    </Section>
  )
}

/** Quiet inset panel used for "In the classical texts" on therapy pages. */
export function ClassicalPanel({ title, paragraphs, brand }: { title: string; paragraphs: string[]; brand: Brand }) {
  if (!paragraphs.length) return null
  const tn = tone[brand]
  return (
    <div className={cn('relative overflow-hidden rounded-[var(--radius-card)] border p-6 md:p-8', tn.border, tn.soft)}>
      <BotanicalSprig className={cn('absolute -right-8 -bottom-16 h-56 rotate-12 opacity-20', tn.text)} />
      <p className={cn('kd-eyebrow relative flex items-center gap-2', tn.text)}>
        <Leaf aria-hidden className="size-4" />
        {title}
      </p>
      <div className="relative mt-4 space-y-4 leading-relaxed text-ink/85">
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- signs and causes

export function RedFlagsCallout({ title, lead, items, className }: { title: string; lead?: string; items: string[]; className?: string }) {
  if (!items.length) return null
  return (
    <div role="note" className={cn('rounded-[var(--radius-card)] border border-danger/20 bg-danger-50 p-6 md:p-8', className)}>
      <div className="flex items-start gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-danger">
          <TriangleAlert aria-hidden className="size-5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[1.15rem] font-semibold text-ink">{title}</h3>
          {lead && <p className="mt-1 text-[0.95rem] text-muted">{lead}</p>}
          <DashList items={items} className="mt-5" />
        </div>
      </div>
    </div>
  )
}

/** Two-column signs / causes cards with an optional red-flag callout underneath. */
export function SignsSection({
  id,
  eyebrow,
  title,
  brand,
  symptoms,
  causes,
  labels,
  redFlags,
}: {
  id: string
  eyebrow: string
  title: string
  brand: Brand
  symptoms: string[]
  causes: string[]
  labels: { symptoms: string; causes: string; redFlagsTitle: string; redFlagsLead: string }
  redFlags: string[]
}) {
  if (!symptoms.length && !causes.length && !redFlags.length) return null
  const tn = tone[brand]
  const col = (heading: string, items: string[], n: string) =>
    items.length > 0 && (
      <article className="flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-paper p-7 md:p-9">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-[1.35rem] font-semibold tracking-[-0.01em] text-ink md:text-[1.45rem]">{heading}</h3>
          <span aria-hidden className={cn('kd-numeral text-4xl', tn.numeral)}>
            {n}
          </span>
        </div>
        <hr className="my-6 border-line" />
        <DashList items={items} />
      </article>
    )
  return (
    <Section id={id} tint={tn.tint}>
      <SectionHeading eyebrow={eyebrow} title={title} brand={brand} />
      <div className="mt-10 grid gap-5 md:mt-12 md:grid-cols-2 md:gap-6">
        {col(labels.symptoms, symptoms, '01')}
        {col(labels.causes, causes, '02')}
      </div>
      <RedFlagsCallout title={labels.redFlagsTitle} lead={labels.redFlagsLead} items={redFlags} className="mt-6" />
    </Section>
  )
}

// ----------------------------------------------------------------------------- Ayurveda band

/** Deep green band with the classical name set large. */
export function AyurvedaBand({ id, eyebrow, title, name, paragraphs }: { id: string; eyebrow: string; title: string; name?: string; paragraphs: string[] }) {
  if (!paragraphs.length) return null
  return (
    <section id={id} className="relative overflow-hidden bg-green-950 py-16 text-white md:py-24">
      <div aria-hidden className="pointer-events-none absolute -top-40 -left-32 size-[28rem] rounded-full bg-green-700/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-24 -bottom-40 size-[24rem] rounded-full bg-gold-500/15 blur-3xl" />
      <BotanicalSprig className="absolute top-8 -right-10 h-[22rem] rotate-[18deg] text-white/[0.06]" />
      <div className="kd-container relative grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <p className="kd-eyebrow text-gold-400">{eyebrow}</p>
          <h2 className="mt-3 text-[2.1rem] leading-[1.08] font-medium text-white sm:text-[2.6rem] md:text-5xl">{title}</h2>
          <LeafDivider tone="light" className="mt-6" />
          {name && <p className="font-display mt-8 text-[2.6rem] leading-[1.1] text-gold-400 italic md:text-[3.25rem] [&:lang(hi)]:not-italic">{name}</p>}
        </div>
        <div className="space-y-5 text-[1.05rem] leading-[1.85] text-white/80 lg:col-span-7 lg:pt-10">
          {paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </div>
    </section>
  )
}

// ----------------------------------------------------------------------------- comparison

/** Side-by-side look-alike cards (sivm style). Scrolls sideways on phones so columns stay comparable. */
export function ComparisonSection({
  id,
  comparison,
  highlight,
  brand,
  labels,
}: {
  id: string
  comparison: NonNullable<ContentBody['comparison']>
  highlight: number
  brand: Brand
  labels: { eyebrow: string; thisPage: string; note: string }
}) {
  const tn = tone[brand]
  const n = comparison.columns.length
  const cols = n >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : n === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
  return (
    <Section id={id} tint={tn.tint}>
      <SectionHeading eyebrow={labels.eyebrow} title={comparison.title} lead={comparison.intro} brand={brand} />
      <ul className={cn('kd-scroll-x -mx-5 mt-10 scroll-px-5 gap-4 px-5 pb-2 md:mx-0 md:mt-12 md:grid md:gap-5 md:overflow-visible md:px-0 md:pb-0', cols)}>
        {comparison.columns.map((c, i) => {
          const self = i === highlight
          return (
            <li
              key={i}
              className={cn(
                'flex w-[82%] flex-col rounded-[var(--radius-card)] border bg-paper p-6 sm:w-[60%] md:w-auto md:p-7',
                self ? cn('border-2 shadow-lift', brand === 'derma' ? 'border-gold-400' : 'border-green-700') : 'border-line',
              )}
            >
              <div className="flex min-h-8 items-start justify-between gap-3">
                <span aria-hidden className={cn('kd-numeral text-4xl', self ? tn.numeral : 'text-subtle')}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                {self && <PillBadge tone={brand === 'derma' ? 'gold' : 'green'}>{labels.thisPage}</PillBadge>}
              </div>
              <h3 className="mt-5 text-[1.25rem] leading-snug font-semibold text-ink">{c.name}</h3>
              <hr className="my-5 border-line" />
              <DashList items={c.points} className="text-[0.97rem]" />
            </li>
          )
        })}
      </ul>
      <p className="mt-6 flex items-center gap-2 text-sm text-muted">
        <Info aria-hidden className="size-4 shrink-0" />
        {labels.note}
      </p>
    </Section>
  )
}

// ----------------------------------------------------------------------------- steps

/** Numbered approach steps in an editorial grid. */
export function StepsGrid({ id, eyebrow, title, lead, steps, brand }: { id: string; eyebrow: string; title: string; lead?: string; steps: { title: string; text: string }[]; brand: Brand }) {
  if (!steps.length) return null
  const tn = tone[brand]
  return (
    <Section id={id}>
      <SectionHeading eyebrow={eyebrow} title={title} lead={lead} brand={brand} />
      <ol className="mt-12 grid gap-x-10 gap-y-10 md:mt-14 md:grid-cols-2 lg:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className="border-t border-line-strong/70 pt-6">
            <span aria-hidden className={cn('kd-numeral block text-[3.25rem]', tn.numeral)}>
              {String(i + 1).padStart(2, '0')}
            </span>
            <h3 className="mt-4 text-[1.2rem] leading-snug font-semibold text-ink">{s.title}</h3>
            <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  )
}

/** Vertical timeline for what happens during a therapy session. */
export function ProcedureTimeline({ id, eyebrow, title, steps, brand, aside }: { id: string; eyebrow: string; title: string; steps: { title: string; text: string }[]; brand: Brand; aside?: ReactNode }) {
  if (!steps.length) return null
  const tn = tone[brand]
  return (
    <Section id={id} tint={tn.tint}>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <SectionHeading eyebrow={eyebrow} title={title} brand={brand} divider />
          {aside && <div className="mt-8">{aside}</div>}
        </div>
        <ol className="relative lg:col-span-8">
          <span aria-hidden className="absolute top-4 bottom-4 left-[1.6rem] w-px bg-line-strong" />
          {steps.map((s, i) => (
            <li key={i} className="relative flex gap-5 pb-9 last:pb-0 md:gap-7">
              <span className={cn('kd-numeral relative flex size-[3.25rem] shrink-0 items-center justify-center rounded-full border bg-paper text-2xl', tn.border, tn.numeral)}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className="pt-2.5">
                <h3 className="text-[1.15rem] leading-snug font-semibold text-ink">{s.title}</h3>
                <p className="mt-1.5 leading-relaxed text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  )
}

// ----------------------------------------------------------------------------- suitability

export function SuitabilitySection({
  id,
  brand,
  suitable,
  notSuitable,
  redFlags,
  labels,
}: {
  id: string
  brand: Brand
  suitable: string[]
  notSuitable: string[]
  redFlags: string[]
  labels: { eyebrow: string; title: string; lead: string; suitableFor: string; notSuitableFor: string; safetyTitle: string }
}) {
  if (!suitable.length && !notSuitable.length) return null
  const list = (items: string[], ok: boolean) => (
    <ul className="space-y-3.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 leading-snug">
          {ok ? (
            <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-green-700" strokeWidth={1.7} />
          ) : (
            <CircleX aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" strokeWidth={1.7} />
          )}
          <span className="text-ink/85">{item}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <Section id={id}>
      <SectionHeading eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead} brand={brand} />
      <div className="mt-10 grid gap-5 md:mt-12 md:grid-cols-2 md:gap-6">
        {suitable.length > 0 && (
          <article className="rounded-[var(--radius-card)] border border-green-200 bg-paper p-7 md:p-9">
            <h3 className="flex items-center gap-3 text-[1.25rem] font-semibold text-ink">
              <ShieldCheck aria-hidden className="size-6 text-green-700" strokeWidth={1.6} />
              {labels.suitableFor}
            </h3>
            <hr className="my-6 border-line" />
            {list(suitable, true)}
          </article>
        )}
        {notSuitable.length > 0 && (
          <article className="rounded-[var(--radius-card)] border border-danger/20 bg-paper p-7 md:p-9">
            <h3 className="flex items-center gap-3 text-[1.25rem] font-semibold text-ink">
              <CircleAlert aria-hidden className="size-6 text-danger" strokeWidth={1.6} />
              {labels.notSuitableFor}
            </h3>
            <hr className="my-6 border-line" />
            {list(notSuitable, false)}
          </article>
        )}
      </div>
      <RedFlagsCallout title={labels.safetyTitle} items={redFlags} className="mt-6" />
    </Section>
  )
}

// ----------------------------------------------------------------------------- tips and duration

export function TipsAndDuration({
  id,
  brand,
  tipsTitle,
  tipsLead,
  tips,
  durationTitle,
  duration,
  resultsVary,
  tint,
}: {
  id: string
  brand: Brand
  tipsTitle: string
  tipsLead: string
  tips: string[]
  durationTitle: string
  duration?: string
  resultsVary: string
  tint?: 'cream' | 'none'
}) {
  if (!tips.length && !duration) return null
  const tn = tone[brand]
  const mentionsVary = duration ? /results vary|अलग-अलग हो सकते|अलग हो सकते/i.test(duration) : false
  return (
    <Section id={id} tint={tint}>
      <div className="grid gap-6 lg:grid-cols-12">
        {tips.length > 0 && (
          <article className={cn('rounded-[var(--radius-card)] border border-line bg-paper p-7 md:p-10', duration ? 'lg:col-span-7' : 'lg:col-span-12')}>
            <h2 className="text-[1.9rem] leading-tight font-medium text-green-950 md:text-[2.25rem]">{tipsTitle}</h2>
            <p className="mt-2 text-muted">{tipsLead}</p>
            <hr className="my-7 border-line" />
            <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-1">
              {tips.map((tip, i) => (
                <li key={i} className="flex gap-3 leading-snug">
                  <Leaf aria-hidden className={cn('mt-0.5 size-[18px] shrink-0', tn.text)} strokeWidth={1.7} />
                  <span className="text-ink/85">{tip}</span>
                </li>
              ))}
            </ul>
          </article>
        )}
        {duration && (
          <article className={cn('relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border p-7 md:p-10', tn.border, tn.soft, tips.length ? 'lg:col-span-5' : 'lg:col-span-12')}>
            <BotanicalSprig className={cn('absolute -right-10 -bottom-20 h-64 rotate-12 opacity-15', tn.text)} />
            <span className={cn('relative flex size-12 items-center justify-center rounded-full border bg-paper', tn.border, tn.text)}>
              <Clock3 aria-hidden className="size-5" strokeWidth={1.6} />
            </span>
            <h2 className="relative mt-6 text-[1.9rem] leading-tight font-medium text-green-950 md:text-[2.1rem]">{durationTitle}</h2>
            <p className="relative mt-4 text-[1.05rem] leading-relaxed text-ink/85">{duration}</p>
            {!mentionsVary && <p className="relative mt-4 text-sm font-semibold text-ink/70">{resultsVary}</p>}
          </article>
        )}
      </div>
    </Section>
  )
}

// ----------------------------------------------------------------------------- related pages

export function RelatedCardsSection({
  id,
  eyebrow,
  title,
  lead,
  cards,
  locale,
  brand,
  labels,
  footer,
  tint,
}: {
  id: string
  eyebrow: string
  title: string
  lead?: string
  cards: ContentCard[]
  locale: Locale
  brand: Brand
  labels: { readMore: string; englishOnly: string; brand: Record<Brand, string> }
  footer?: ReactNode
  tint?: 'cream' | 'none'
}) {
  if (!cards.length) return null
  return (
    <Section id={id} tint={tint}>
      <SectionHeading eyebrow={eyebrow} title={title} lead={lead} brand={brand} />
      <ul className="mt-10 grid gap-5 sm:grid-cols-2 md:mt-12 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.slug}>
            <ContentCardLink card={c} locale={locale} compact labels={{ readMore: labels.readMore, englishOnly: labels.englishOnly, brand: labels.brand[c.brand] }} />
          </li>
        ))}
      </ul>
      {footer}
    </Section>
  )
}

/** Inline chip links, e.g. "Related conditions: Dandruff · Psoriasis". */
export function RelatedChips({ label, cards, locale }: { label: string; cards: ContentCard[]; locale: Locale }) {
  if (!cards.length) return null
  return (
    <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
      <p className="kd-eyebrow shrink-0 text-subtle">{label}</p>
      <ul className="flex flex-wrap gap-2">
        {cards.map((c) => (
          <li key={c.slug}>
            <Link
              href={href(locale, contentPath(c.type, c.slug))}
              lang={c.locale !== locale ? c.locale : undefined}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-paper px-4 text-sm font-medium text-ink/85 transition-colors hover:border-green-700 hover:text-green-900"
            >
              <span aria-hidden className={cn('size-1.5 rounded-full', tone[c.brand].dot)} />
              {c.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ----------------------------------------------------------------------------- FAQs

export function FaqSection({
  id,
  eyebrow,
  title,
  faqs,
  brand,
  more,
  askLabel,
  askHref,
}: {
  id: string
  eyebrow: string
  title: string
  faqs: { q: string; a: string }[]
  brand: Brand
  more: string
  askLabel: string
  askHref: string
}) {
  if (!faqs.length) return null
  return (
    <Section id={id} tint="cream">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <SectionHeading eyebrow={eyebrow} title={title} brand={brand} divider />
            <p className="mt-8 text-muted">{more}</p>
            <a
              href={askHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950"
            >
              {askLabel}
            </a>
          </div>
        </div>
        <div className="lg:col-span-8">
          <FaqList items={faqs} />
        </div>
      </div>
    </Section>
  )
}

// ----------------------------------------------------------------------------- disclaimer

export function TrustNote({ disclaimer, noGuarantee, reviewed }: { disclaimer: string; noGuarantee: string; reviewed?: string | null }) {
  return (
    <section className="border-y border-line bg-paper py-8">
      <div className="kd-container flex flex-col gap-4 text-sm leading-relaxed text-muted md:flex-row md:items-start md:gap-10">
        {reviewed && (
          <p className="flex shrink-0 items-center gap-2 font-semibold text-green-900">
            <ShieldCheck aria-hidden className="size-4" />
            {reviewed}
          </p>
        )}
        <p className="flex items-start gap-2">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {disclaimer} {noGuarantee}
          </span>
        </p>
      </div>
    </section>
  )
}
