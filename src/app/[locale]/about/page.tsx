import type { Metadata } from 'next'
import Image from 'next/image'
import { CalendarDays, Compass, Ear, Eye, HandHeart, Languages, RefreshCcw, Scale, ShieldCheck, Sofa, Sprout, Target, type LucideIcon } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic } from '@/lib/settings'
import { formatNumber } from '@/lib/format'
import { localizedUrl, pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, aboutPageLd, medicalClinicLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { LeafDivider, NumberedCard, Section, SectionHeading } from '@/components/ui/primitives'
import { BotanicalSprig } from '@/components/ui/brand'
import { PageHero } from '@/components/marketing/PageHero'
import { StatsBar } from '@/components/marketing/StatsBar'
import { ConfidentialityNote } from '@/components/marketing/ConfidentialityNote'
import { ProcessSteps } from '@/components/marketing/ProcessSteps'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref, brandedTitle } from '@/components/marketing/links'

const APPROACH_ICONS: LucideIcon[] = [Ear, Compass, RefreshCcw]
const VALUE_ICONS: LucideIcon[] = [Scale, ShieldCheck, HandHeart, Sprout, Sofa, Languages]

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.about.meta
  return {
    ...pageMetadata({ locale, path: '/about', title: m.title, description: withCity(m.description, placeOf(clinic)), keywords: m.keywords }),
    title: brandedTitle(m.title),
  }
}

export default async function AboutPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const clinic = await getClinic()
  const p = t.pages.about
  const shared = t.pages.shared
  const stats = [
    clinic.stats.years > 0 && { value: `${formatNumber(clinic.stats.years, locale)}+`, label: shared.stats.years },
    clinic.stats.patients > 0 && { value: `${formatNumber(clinic.stats.patients, locale)}+`, label: shared.stats.patients },
    clinic.stats.treatments > 0 && { value: `${formatNumber(clinic.stats.treatments, locale)}+`, label: shared.stats.treatments },
  ].filter(Boolean) as { value: string; label: string }[]

  return (
    <>
      <JsonLd
        data={[
          aboutPageLd({ name: p.meta.title, url: localizedUrl(locale, '/about'), description: withCity(p.meta.description, placeOf(clinic)), locale }),
          medicalClinicLd(clinic, locale),
        ]}
      />
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.about, path: '/about' }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        actions={
          <>
            <ButtonLink href={bookHref(locale)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
              {shared.cta.book}
            </ButtonLink>
            <ButtonLink href={href(locale, '/doctor')} variant="outline" size="lg" arrow>
              {t.home.doctor.meet}
            </ButtonLink>
          </>
        }
        aside={
          <div className="relative mx-auto aspect-square w-full max-w-[20rem] lg:max-w-[24rem]" aria-hidden>
            <div className="absolute inset-0 rounded-full border border-gold-200 bg-[radial-gradient(circle_at_35%_30%,var(--color-paper)_0%,var(--color-cream)_100%)]" />
            <div className="absolute inset-[9%] rounded-full border border-dashed border-line-strong/70" />
            <BotanicalSprig className="absolute -bottom-4 -left-8 h-[70%] -rotate-[20deg] text-green-700/15" />
            <div className="absolute inset-[20%] flex items-center justify-center rounded-full bg-white shadow-lift">
              <Image src="/brand/logo-full.webp" alt="" width={800} height={800} sizes="15rem" className="h-auto w-[86%]" />
            </div>
          </div>
        }
      />

      <Section id="story">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-4">
            <SectionHeading title={p.storyTitle} divider />
          </div>
          <div className="kd-prose lg:col-span-8">
            {p.story.map((para, i) => (
              <p key={i} className={i === 0 ? 'text-[1.15rem] text-ink md:text-[1.25rem]' : 'text-ink/80'}>
                {para}
              </p>
            ))}
          </div>
        </div>
        {stats.length > 0 && <StatsBar items={stats} className="mt-12 md:mt-16" />}
      </Section>

      <section className="relative overflow-hidden bg-green-950 py-16 text-white md:py-24">
        <div aria-hidden className="pointer-events-none absolute -top-40 -right-32 size-[30rem] rounded-full bg-green-700/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-32 size-[26rem] rounded-full bg-gold-500/15 blur-3xl" />
        <div className="kd-container relative grid gap-5 md:grid-cols-2 md:gap-6">
          {[
            { icon: Target, title: p.missionTitle, text: p.mission },
            { icon: Eye, title: p.visionTitle, text: p.vision },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-[var(--radius-card)] border border-white/10 bg-white/[0.04] p-7 md:p-10">
              <span className="flex size-12 items-center justify-center rounded-full border border-gold-400/40 text-gold-400">
                <Icon aria-hidden className="size-5" strokeWidth={1.6} />
              </span>
              <h2 className="mt-6 text-[2rem] leading-tight font-medium text-white md:text-[2.4rem]">{title}</h2>
              <LeafDivider tone="light" className="mt-4" />
              <p className="mt-5 text-[1.05rem] leading-relaxed text-white/80 md:text-lg">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <Section id="approach">
        <SectionHeading title={p.approachTitle} lead={p.approachLead} divider />
        <div className="mt-10 grid gap-5 md:mt-14 md:grid-cols-3 md:gap-6">
          {p.approach.map((a, i) => {
            const Icon = APPROACH_ICONS[i % APPROACH_ICONS.length]
            return (
              <NumberedCard
                key={a.title}
                number={i + 1}
                brand={i === 1 ? 'derma' : 'kesh'}
                badge={
                  <span className="flex size-10 items-center justify-center rounded-full border border-line text-green-800">
                    <Icon aria-hidden className="size-[18px]" strokeWidth={1.6} />
                  </span>
                }
                title={a.title}
                description={a.text}
              />
            )
          })}
        </div>
      </Section>

      <Section tint="cream" id="values">
        <SectionHeading title={p.valuesTitle} />
        <ul className="mt-10 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-2 lg:grid-cols-3 md:mt-12">
          {p.values.map((v, i) => {
            const Icon = VALUE_ICONS[i % VALUE_ICONS.length]
            return (
              <li key={v.title} className="flex gap-4 bg-paper p-6 md:p-7">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gold-50 text-gold-700">
                  <Icon aria-hidden className="size-5" strokeWidth={1.6} />
                </span>
                <div>
                  <h3 className="text-[1.1rem] font-semibold text-ink">{v.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-muted">{v.text}</p>
                </div>
              </li>
            )
          })}
        </ul>
        <ConfidentialityNote title={shared.confidentiality.title} text={shared.confidentiality.text} className="mt-8" />
      </Section>

      <ProcessSteps t={shared.process} tint="none" id="process" />

      <CtaBand />
    </>
  )
}
