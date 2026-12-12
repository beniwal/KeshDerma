import { Clock, Mail, MapPin, Phone } from 'lucide-react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import type { ClinicSettings, SiteSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { formatPhone } from '@/lib/format'
import { telLink, waLink } from '@/lib/phone'
import { Section, SectionHeading } from '@/components/ui/primitives'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { ClinicHours } from '@/components/marketing/ClinicHours'
import { addressLine } from '@/components/marketing/links'
import { MapEmbed } from '@/components/site/MapEmbed'
import { CarePartners } from '@/components/marketing/CarePartners'
import { EnquiryForm } from '@/components/forms/EnquiryForm'
import { enquiryLabels } from '@/components/forms/labels'

/**
 * "Visit the clinic": address, contact lines, hours, click-to-load map and a call-back form. For an
 * online-only practice the address and map give way to where care happens: the video consultation,
 * the partner hospital and the medicine stockist.
 */
export function VisitSection({
  locale,
  t,
  clinic,
  site,
  source = '/',
  turnstileSiteKey,
}: {
  locale: Locale
  t: Dictionary
  clinic: ClinicSettings
  site: SiteSettings
  source?: string
  turnstileSiteKey: string | null
}) {
  const v = t.home.visit
  const s = t.pages.shared
  const address = addressLine(clinic.address)
  const online = clinic.onlineOnly
  const lines = [
    { icon: Phone, label: t.common.contact.phone, value: formatPhone(clinic.phone), href: telLink(clinic.phone), external: false },
    {
      icon: null,
      label: t.common.contact.whatsapp,
      value: formatPhone(clinic.whatsapp),
      href: waLink(clinic.whatsapp, tx(site.whatsappMessage, locale)),
      external: true,
    },
    { icon: Mail, label: t.common.contact.email, value: clinic.email, href: `mailto:${clinic.email}`, external: false },
  ]

  return (
    <Section tint="cream" id="visit">
      <SectionHeading eyebrow={v.eyebrow} title={v.title} lead={v.lead} />
      {online && <CarePartners locale={locale} t={t} clinic={clinic} className="mt-10 md:mt-14" />}
      <div className="mt-10 grid grid-cols-1 gap-6 md:mt-14 lg:grid-cols-12 lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-7">
            {!online && (
              <div className="flex gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700">
                  <MapPin aria-hidden className="size-5" strokeWidth={1.7} />
                </span>
                <div>
                  <p className="kd-eyebrow text-gold-700">{v.addressLabel}</p>
                  <address className="mt-1.5 leading-relaxed text-ink not-italic">{address}</address>
                </div>
              </div>
            )}
            <ul className={cn('grid grid-cols-1 gap-2', !online && 'mt-6 border-t border-line pt-5')}>
              {lines.map((l) => (
                <li key={l.label}>
                  <a
                    href={l.href}
                    {...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="group flex min-w-0 items-center gap-3 rounded-xl py-1.5 text-[0.95rem] transition-colors hover:text-green-800"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-green-800 group-hover:border-green-700">
                      {l.icon ? <l.icon aria-hidden className="size-4" /> : <WhatsAppIcon size={16} className="text-[#1fa855]" />}
                    </span>
                    <span className="w-20 shrink-0 text-muted">{l.label}</span>
                    <span className="min-w-0 truncate font-semibold text-ink group-hover:text-green-800">{l.value}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-3 flex items-center gap-2 font-semibold text-ink">
                <Clock aria-hidden className="size-4 text-gold-700" />
                {s.hours.title}
              </p>
              <ClinicHours hours={clinic.hours} locale={locale} closedLabel={s.hours.closed} />
            </div>
          </div>
          {!online && (
            <MapEmbed
              lat={clinic.geo.lat}
              lng={clinic.geo.lng}
              mapUrl={clinic.mapUrl}
              labels={{ ...s.map, external: t.common.a11y.external }}
              heightClass="h-56 md:h-64"
            />
          )}
        </div>
        <div className="min-w-0 lg:col-span-7">
          <div className="h-full rounded-[var(--radius-card)] border border-line bg-paper p-6 shadow-soft sm:p-8 md:p-10">
            <EnquiryForm locale={locale} source={source} labels={enquiryLabels(t)} turnstileSiteKey={turnstileSiteKey} />
          </div>
        </div>
      </div>
    </Section>
  )
}
