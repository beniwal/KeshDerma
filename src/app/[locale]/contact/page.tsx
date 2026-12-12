import type { Metadata } from 'next'
import { ArrowUpRight, CalendarDays, Clock, Mail, MapPin, Phone, Video, type LucideIcon } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { getTurnstileSiteKey } from '@/lib/integration-settings'
import { tx } from '@/lib/i18n-text'
import { formatPhone } from '@/lib/format'
import { telLink, waLink } from '@/lib/phone'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, medicalClinicLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { PageHero } from '@/components/marketing/PageHero'
import { ClinicHours } from '@/components/marketing/ClinicHours'
import { ConfidentialityNote } from '@/components/marketing/ConfidentialityNote'
import { addressLine, bookHref, brandedTitle } from '@/components/marketing/links'
import { MapEmbed } from '@/components/site/MapEmbed'
import { CarePartners } from '@/components/marketing/CarePartners'
import { EnquiryForm } from '@/components/forms/EnquiryForm'
import { enquiryLabels } from '@/components/forms/labels'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.contact.meta
  const title = withCity(m.title, placeOf(clinic))
  return {
    ...pageMetadata({ locale, path: '/contact', title, description: withCity(m.description, placeOf(clinic)), keywords: m.keywords }),
    title: brandedTitle(title),
  }
}

export default async function ContactPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [clinic, site, turnstileSiteKey] = await Promise.all([getClinic(), getSiteSettings(), getTurnstileSiteKey()])
  const p = t.pages.contact
  const shared = t.pages.shared
  const address = addressLine(clinic.address)
  const external = t.common.a11y.external

  const cards: { key: string; icon: LucideIcon | 'wa'; title: string; text: string; value: string; href: string; ext: boolean; tone: string }[] = [
    { key: 'call', icon: Phone, title: p.callTitle, text: p.callText, value: formatPhone(clinic.phone), href: telLink(clinic.phone), ext: false, tone: 'bg-green-50 text-green-700' },
    {
      key: 'whatsapp',
      icon: 'wa',
      title: p.whatsappTitle,
      text: p.whatsappText,
      value: formatPhone(clinic.whatsapp),
      href: waLink(clinic.whatsapp, tx(site.whatsappMessage, locale)),
      ext: true,
      tone: 'bg-[#e8f7ee] text-[#1fa855]',
    },
    { key: 'email', icon: Mail, title: p.emailTitle, text: p.emailText, value: clinic.email, href: `mailto:${clinic.email}`, ext: false, tone: 'bg-gold-50 text-gold-700' },
    clinic.onlineOnly
      ? { key: 'visit', icon: Video, title: p.visitTitle, text: p.visitText, value: p.visitAction, href: bookHref(locale), ext: false, tone: 'bg-cream text-green-800' }
      : { key: 'visit', icon: MapPin, title: p.visitTitle, text: address, value: shared.map.directions, href: clinic.mapUrl, ext: true, tone: 'bg-cream text-green-800' },
  ]

  return (
    <>
      <JsonLd data={medicalClinicLd(clinic, locale)} />
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.contact, path: '/contact' }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        compact
        actions={
          <ButtonLink href={bookHref(locale)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
            {t.common.cta.bookAppointment}
          </ButtonLink>
        }
      />

      <div className="kd-container -mt-6 md:-mt-10">
        <ul className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {cards.map((c) => (
            <li key={c.key} className="min-w-0">
              <a
                href={c.href}
                {...(c.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="group relative flex h-full gap-4 rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-soft transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-lift sm:flex-col sm:gap-0 sm:p-6"
              >
                <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-full', c.tone)}>
                  {c.icon === 'wa' ? <WhatsAppIcon size={22} /> : <c.icon aria-hidden className="size-5" strokeWidth={1.7} />}
                </span>
                <ArrowUpRight aria-hidden className="absolute top-5 right-5 size-4 text-subtle transition-colors group-hover:text-ink" />
                <div className="flex min-w-0 flex-1 flex-col pr-5 sm:pr-0">
                  <h2 className="font-sans text-[1.05rem] font-semibold tracking-normal text-ink sm:mt-5 sm:text-[1.1rem]">{c.title}</h2>
                  <span className={cn('mt-1 text-[0.9rem] leading-relaxed text-muted', c.key !== 'visit' && 'hidden sm:block')}>{c.text}</span>
                  <span className="mt-1 font-semibold break-words text-green-800 group-hover:text-green-950 sm:mt-auto sm:pt-4">
                    {c.value}
                    {c.ext && <span className="sr-only"> {external}</span>}
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </div>

      <Section id="message">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
            <div>
              <SectionHeading title={p.mapTitle} titleClassName="text-[2rem] sm:text-[2.3rem] md:text-[2.6rem]" />
              {!clinic.onlineOnly && <address className="mt-4 leading-relaxed text-ink/80 not-italic">{address}</address>}
            </div>
            {clinic.onlineOnly ? (
              <CarePartners locale={locale} t={t} clinic={clinic} show={['hospital', 'pharmacy']} stack />
            ) : (
              <MapEmbed lat={clinic.geo.lat} lng={clinic.geo.lng} mapUrl={clinic.mapUrl} labels={{ ...shared.map, external }} />
            )}
            <div className="rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-7">
              <p className="mb-4 flex items-center gap-2 font-semibold text-ink">
                <Clock aria-hidden className="size-4 text-gold-700" />
                {shared.hours.title}
              </p>
              <ClinicHours hours={clinic.hours} locale={locale} closedLabel={shared.hours.closed} />
              <p className="mt-5 border-t border-line pt-4 text-[0.88rem] leading-relaxed text-muted">{p.hoursNote}</p>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-[var(--radius-card)] border border-line bg-paper p-6 shadow-soft sm:p-8 md:p-10">
              <EnquiryForm locale={locale} source="/contact" labels={enquiryLabels(t)} variant="message" title={p.formTitle} lead={p.formLead} turnstileSiteKey={turnstileSiteKey} />
            </div>
            <ConfidentialityNote title={shared.confidentiality.title} text={shared.confidentiality.text} className="mt-6" />
          </div>
        </div>
      </Section>
    </>
  )
}
