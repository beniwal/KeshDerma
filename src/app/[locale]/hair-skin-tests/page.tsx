import type { Metadata } from 'next'
import { Activity, CalendarDays, Fingerprint, FlaskConical, Info, Microscope, Ruler, ScanFace, type LucideIcon } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic } from '@/lib/settings'
import { getServices } from '@/lib/data/clinic'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { ButtonLink } from '@/components/ui/Button'
import { DashList, PillBadge, Section, SectionHeading, type Brand } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { PageHero } from '@/components/marketing/PageHero'
import { ServiceCards } from '@/components/marketing/ServiceCards'
import { TridoshaDiagram } from '@/components/marketing/TridoshaDiagram'
import { ConfidentialityNote } from '@/components/marketing/ConfidentialityNote'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref } from '@/components/marketing/links'

const ICONS: Record<string, LucideIcon> = {
  prakriti: Fingerprint,
  nadi: Activity,
  trichoscopy: Microscope,
  density: Ruler,
  skin: ScanFace,
  labs: FlaskConical,
}

const tone: Record<Brand, { icon: string; badge: 'green' | 'gold' | 'neutral'; top: string }> = {
  kesh: { icon: 'bg-green-50 text-green-700 border-green-200', badge: 'green', top: 'border-t-green-700' },
  derma: { icon: 'bg-gold-50 text-gold-700 border-gold-200', badge: 'gold', top: 'border-t-gold-500' },
  both: { icon: 'bg-cream text-green-800 border-line', badge: 'neutral', top: 'border-t-line-strong' },
}

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.tests.meta
  return pageMetadata({
    locale,
    path: '/hair-skin-tests',
    title: withCity(m.title, placeOf(clinic)),
    description: withCity(m.description, placeOf(clinic)),
    keywords: m.keywords,
  })
}

export default async function TestsPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const services = await getServices()
  const p = t.pages.tests
  const shared = t.pages.shared
  const brandName: Record<Brand, string> = {
    kesh: t.common.brand.keshLine,
    derma: t.common.brand.dermaLine,
    both: t.common.enquiry.concernOptions.both,
  }
  const doshas = t.home.hero.doshas.split('·').map((s) => s.trim()) as [string, string, string]
  const assessments = services.filter((s) => s.slug === 'hair-analysis' || s.slug === 'prakriti-analysis')

  return (
    <>
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.tests, path: '/hair-skin-tests' }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        actions={
          <>
            <ButtonLink href={bookHref(locale, 'hair-analysis')} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
              {p.bookHair}
            </ButtonLink>
            <ButtonLink href={bookHref(locale, 'prakriti-analysis')} variant="outline" size="lg" arrow>
              {p.bookPrakriti}
            </ButtonLink>
          </>
        }
        aside={<TridoshaDiagram labels={doshas} caption={p.items[0]?.title} />}
      />

      <Section id="assessments">
        <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {p.items.map((item, i) => {
            const brand = (['kesh', 'derma', 'both'].includes(item.brand) ? item.brand : 'both') as Brand
            const Icon = ICONS[item.key] ?? Fingerprint
            const tn = tone[brand]
            return (
              <li
                key={item.key}
                id={item.key}
                className={cn('flex flex-col rounded-[var(--radius-card)] border border-t-[3px] border-line bg-paper p-6 md:p-7', tn.top)}
              >
                <div className="flex items-start justify-between gap-4">
                  <span className={cn('flex size-12 items-center justify-center rounded-full border', tn.icon)}>
                    <Icon aria-hidden className="size-5" strokeWidth={1.6} />
                  </span>
                  <span className="flex items-center gap-3">
                    <PillBadge tone={tn.badge}>{brandName[brand]}</PillBadge>
                    <span className="kd-numeral text-3xl text-subtle" aria-hidden>
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  </span>
                </div>
                <h2 className="mt-6 font-sans text-[1.25rem] leading-snug font-semibold tracking-normal text-ink">{item.title}</h2>
                <dl className="mt-5 flex flex-1 flex-col gap-4 text-[0.95rem]">
                  <div>
                    <dt className="kd-eyebrow text-[0.66rem] text-gold-700">{p.what}</dt>
                    <dd className="mt-1.5 leading-relaxed text-ink/80">{item.what}</dd>
                  </div>
                  <div>
                    <dt className="kd-eyebrow text-[0.66rem] text-gold-700">{p.why}</dt>
                    <dd className="mt-1.5 leading-relaxed text-ink/80">{item.why}</dd>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
                    <dt className="text-[0.8rem] font-semibold text-muted">{p.duration}</dt>
                    <dd className="text-right font-semibold text-green-900">{item.duration}</dd>
                  </div>
                </dl>
              </li>
            )
          })}
        </ol>
      </Section>

      <Section tint="cream" id="labs">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <SectionHeading title={p.labsTitle} divider />
            <p className="mt-6 flex gap-3 rounded-2xl border border-line bg-paper p-5 text-[0.95rem] leading-relaxed text-ink/80">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" />
              {p.labsNote}
            </p>
          </div>
          <div className="lg:col-span-7">
            <div className="rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-8">
              <DashList items={p.labs} />
            </div>
            <ConfidentialityNote title={shared.confidentiality.title} text={shared.confidentiality.text} className="mt-5" />
          </div>
        </div>
      </Section>

      <Section id="book" className="pb-4 md:pb-6">
        <SectionHeading title={p.ctaTitle} lead={p.ctaLead} />
        <ServiceCards
          services={assessments}
          locale={locale}
          t={shared.services}
          brandLabels={brandName}
          columns={2}
          className="mt-10 md:mt-12"
        />
        <p className="mt-8 text-[0.85rem] text-muted">{t.common.disclaimer.short}</p>
      </Section>

      <CtaBand service="hair-analysis" bookLabel={p.bookHair} />
    </>
  )
}
