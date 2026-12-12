import type { Metadata } from 'next'
import { ArrowDown, CalendarDays } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { plural } from '@/i18n/translate'
import type { Locale } from '@/i18n/config'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { listContent, contentPath, type Brand, type ContentCard } from '@/lib/data/content'
import { tx } from '@/lib/i18n-text'
import { waLink } from '@/lib/phone'
import { JsonLd } from '@/lib/seo/jsonld'
import { localizedUrl, pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { DashList, Section, SectionHeading } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { PageHero } from '@/components/marketing/PageHero'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref } from '@/components/marketing/links'
import { CarePartners } from '@/components/marketing/CarePartners'
import { BodyMap } from './BodyMap'
import { ContentCardLink } from './ContentCardLink'
import { groupByBrand } from './schema'
import { TrustNote } from './sections'

type Kind = 'condition' | 'treatment'
const PATH: Record<Kind, string> = { condition: '/conditions', treatment: '/treatments' }

export async function contentIndexMetadata(kind: Kind): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = kind === 'condition' ? t.content.conditions : t.content.treatments
  const city = placeOf(clinic, kind === 'treatment' ? 'therapy' : 'consult', locale)
  return pageMetadata({ locale, path: PATH[kind], title: withCity(m.metaTitle, city), description: withCity(m.metaDescription, city), keywords: m.metaKeywords })
}

/** /conditions and /treatments: hero, one tinted band per sub-brand, guidance band, CTA. */
export async function ContentIndex({ kind }: { kind: Kind }) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [cards, clinic, site] = await Promise.all([listContent(kind, locale), getClinic(), getSiteSettings()])
  const c = t.content
  const m = kind === 'condition' ? c.conditions : c.treatments
  const groups = groupByBrand(cards)
  const order: Brand[] = ['kesh', 'derma', 'both']
  const present = order.filter((b) => groups[b].length > 0)
  const heading = (b: Brand) => (b === 'kesh' ? [m.keshTitle, m.keshLead] : b === 'derma' ? [m.dermaTitle, m.dermaLead] : [m.bothTitle, m.bothLead])
  const wa = waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))
  const labels = (b: Brand) => ({ readMore: c.card.readMore, englishOnly: c.card.englishOnly, brand: c.brand[b] })

  return (
    <>
      <PageHero
        locale={locale}
        homeLabel={c.home}
        breadcrumbLabel={c.breadcrumb}
        crumbs={[{ name: m.crumb, path: PATH[kind] }]}
        eyebrow={m.eyebrow}
        title={m.title}
        lead={m.lead}
        actions={
          <>
            <ButtonLink href={bookHref(locale)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
              {c.hero.book}
            </ButtonLink>
            <ButtonLink href={wa} variant="light" size="lg" icon={<WhatsAppIcon size={18} className="text-[#1fa855]" />}>
              {c.hero.whatsapp}
            </ButtonLink>
          </>
        }
        aside={
          present.length > 0 ? (
            <nav aria-label={c.hero.onThisPage} className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper/90 shadow-soft backdrop-blur">
              <ul className="divide-y divide-line">
                {present.map((b) => (
                  <li key={b}>
                    <a href={`#${b}`} className="group flex items-center gap-5 px-6 py-5 transition-colors hover:bg-ivory md:px-8 md:py-6">
                      <span aria-hidden className={cn('h-10 w-1 rounded-full', b === 'kesh' ? 'bg-green-700' : b === 'derma' ? 'bg-gold-500' : 'bg-green-800')} />
                      <span className="min-w-0 flex-1">
                        <span className={cn('kd-eyebrow block', b === 'derma' ? 'text-gold-700' : 'text-green-700')}>{c.brand[b]}</span>
                        <span className="font-display mt-1 block text-[1.6rem] leading-tight text-green-950">{heading(b)[0]}</span>
                      </span>
                      <span className="text-sm text-muted">{plural(m.count, groups[b].length)}</span>
                      <ArrowDown aria-hidden className="size-4 text-muted transition-transform group-hover:translate-y-0.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : undefined
        }
      />

      {present.length === 0 && (
        <Section>
          <p className="max-w-xl text-muted">{m.empty}</p>
        </Section>
      )}

      {present.map((b) => (
        <Section key={b} id={b} tint={b === 'kesh' ? 'kesh' : b === 'derma' ? 'derma' : 'cream'}>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <SectionHeading eyebrow={c.brand[b]} title={heading(b)[0]} lead={heading(b)[1]} brand={b} />
            <p className="kd-numeral hidden shrink-0 text-[5.5rem] text-subtle/60 md:block" aria-hidden>
              {String(groups[b].length).padStart(2, '0')}
            </p>
          </div>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 md:mt-12 lg:grid-cols-3">
            {groups[b].map((card) => (
              <li key={card.slug}>
                <ContentCardLink card={card} locale={locale} labels={labels(b)} />
              </li>
            ))}
          </ul>
        </Section>
      ))}

      {kind === 'condition' && (
        <Section id="body-map">
          <SectionHeading eyebrow={c.conditions.bodyMap.eyebrow} title={c.conditions.bodyMap.title} lead={c.conditions.bodyMap.lead} />
          <div className="mt-10 md:mt-12">
            <BodyMap labels={{ ...c.conditions.bodyMap, external: t.common.a11y.external }} />
          </div>
        </Section>
      )}

      {kind === 'condition' ? (
        <Section>
          <div className="grid gap-10 rounded-[var(--radius-card)] border border-line bg-paper p-7 md:p-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <SectionHeading eyebrow={c.conditions.notSureEyebrow} title={c.conditions.notSureTitle} lead={c.conditions.notSureBody} />
            </div>
            <div className="lg:col-span-5">
              <DashList items={c.conditions.notSurePoints} />
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href={bookHref(locale)} icon={<CalendarDays aria-hidden className="size-4" />}>
                  {c.hero.book}
                </ButtonLink>
                <ButtonLink href={wa} variant="outline" arrow>
                  {c.hero.whatsapp}
                </ButtonLink>
              </div>
            </div>
          </div>
        </Section>
      ) : (
        <Section>
          <SectionHeading eyebrow={c.treatments.howEyebrow} title={c.treatments.howTitle} />
          <ol className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-3">
            {c.treatments.how.map((s, i) => (
              <li key={s.title} className="border-t border-line-strong/70 pt-6">
                <span aria-hidden className="kd-numeral block text-[3.25rem] text-gold-600">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-4 text-[1.2rem] leading-snug font-semibold text-ink">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
          {clinic.onlineOnly && (
            <div className="mt-14 grid gap-6 lg:grid-cols-12 lg:items-start">
              <p className="leading-relaxed text-ink/80 lg:col-span-5 lg:pt-2 lg:text-[1.05rem]">{t.pages.shared.partners.therapyNote}</p>
              <CarePartners locale={locale} t={t} clinic={clinic} show={['hospital']} className="lg:col-span-7" />
            </div>
          )}
        </Section>
      )}

      <TrustNote disclaimer={t.common.disclaimer.short} noGuarantee={c.trust.noGuarantee} />
      <CtaBand title={c.cta.title} lead={c.cta.lead} bookLabel={c.cta.book} />
      <JsonLd data={itemListLd(cards, locale, m.title)} />
    </>
  )
}

function itemListLd(cards: ContentCard[], locale: Locale, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    itemListElement: cards.map((card, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: card.title,
      url: localizedUrl(locale, contentPath(card.type, card.slug)),
    })),
  }
}
