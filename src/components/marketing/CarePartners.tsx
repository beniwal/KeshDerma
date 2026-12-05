import { Building2, MapPin, Phone, Pill, Video, type LucideIcon } from 'lucide-react'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import type { ClinicSettings, Partner } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { formatPhone } from '@/lib/format'
import { telLink, waLink } from '@/lib/phone'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { bookHref } from '@/components/marketing/links'

export type CarePlace = 'online' | 'hospital' | 'pharmacy'

/**
 * Where care happens for an online practice: the video consultation itself, the partner hospital
 * where in-person therapies are given, and the store that supplies prescribed medicines. The
 * partners come from the clinic settings (`clinic.partners`).
 */
export function CarePartners({
  locale,
  t,
  clinic,
  show = ['online', 'hospital', 'pharmacy'],
  stack = false,
  className,
}: {
  locale: Locale
  t: Dictionary
  clinic: ClinicSettings
  show?: CarePlace[]
  /** One card per row, for narrow columns. */
  stack?: boolean
  className?: string
}) {
  const l = t.pages.shared.partners
  const cols = stack ? '' : show.length >= 3 ? 'lg:grid-cols-3' : show.length === 2 ? 'md:grid-cols-2' : ''
  return (
    <ul className={cn('grid grid-cols-1 gap-4 md:gap-5', cols, className)}>
      {show.map((place) =>
        place === 'online' ? (
          <li key={place} className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-7">
            <CardHead icon={Video} tone="bg-green-50 text-green-700" eyebrow={l.online.title} />
            <p className="mt-4 leading-relaxed text-ink/80">{l.online.text}</p>
            <div className="mt-auto pt-6">
              <ButtonLink href={bookHref(locale)} size="md" arrow>
                {l.online.action}
              </ButtonLink>
            </div>
          </li>
        ) : (
          <PartnerCard
            key={place}
            partner={clinic.partners[place]}
            icon={place === 'hospital' ? Building2 : Pill}
            tone={place === 'hospital' ? 'bg-gold-50 text-gold-700' : 'bg-cream text-green-800'}
            eyebrow={place === 'hospital' ? l.hospitalTitle : l.pharmacyTitle}
            locale={locale}
            labels={{ map: l.map, call: l.call, whatsapp: l.whatsapp, external: t.common.a11y.external }}
          />
        ),
      )}
    </ul>
  )
}

function CardHead({ icon: Icon, tone, eyebrow }: { icon: LucideIcon; tone: string; eyebrow: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', tone)}>
        <Icon aria-hidden className="size-5" strokeWidth={1.7} />
      </span>
      <h3 className="kd-eyebrow text-gold-700">{eyebrow}</h3>
    </div>
  )
}

function PartnerCard({
  partner,
  icon,
  tone,
  eyebrow,
  locale,
  labels,
}: {
  partner: Partner
  icon: LucideIcon
  tone: string
  eyebrow: string
  locale: Locale
  labels: { map: string; call: string; whatsapp: string; external: string }
}) {
  const note = partner.note ? tx(partner.note, locale) : ''
  const link = 'inline-flex items-center gap-1.5 font-semibold text-green-800 hover:text-green-950'
  return (
    <li className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line bg-paper p-6 md:p-7">
      <CardHead icon={icon} tone={tone} eyebrow={eyebrow} />
      <p className="mt-4 font-display text-[1.35rem] leading-snug text-green-950">{partner.name}</p>
      <p className="mt-1 text-[0.92rem] font-medium text-muted">{tx(partner.role, locale)}</p>
      <address className="mt-4 flex gap-2 leading-relaxed text-ink/80 not-italic">
        <MapPin aria-hidden className="mt-1 size-4 shrink-0 text-gold-700" />
        {tx(partner.address, locale)}
      </address>
      {note && <p className="mt-3 rounded-xl bg-green-50 px-3.5 py-2.5 text-[0.9rem] leading-relaxed text-green-900">{note}</p>}
      <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 pt-5 text-[0.95rem]">
        {partner.mapUrl && (
          <a href={partner.mapUrl} target="_blank" rel="noopener noreferrer" className={link}>
            <MapPin aria-hidden className="size-4" />
            {labels.map}
            <span className="sr-only"> {labels.external}</span>
          </a>
        )}
        {partner.phone && (
          <a href={telLink(partner.phone)} className={link}>
            <Phone aria-hidden className="size-4" />
            <span>
              {labels.call} <span className="tabular-nums">{formatPhone(partner.phone)}</span>
            </span>
          </a>
        )}
        {partner.whatsapp && (
          <a href={waLink(partner.whatsapp)} target="_blank" rel="noopener noreferrer" className={link}>
            <WhatsAppIcon size={16} className="text-[#1fa855]" />
            {labels.whatsapp}
            <span className="sr-only"> {labels.external}</span>
          </a>
        )}
      </div>
    </li>
  )
}
