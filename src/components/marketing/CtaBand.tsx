import { CalendarDays, Phone } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { telLink, waLink } from '@/lib/phone'
import { ButtonLink } from '@/components/ui/Button'
import { BotanicalSprig, Emblem } from '@/components/ui/brand'
import { LeafDivider, type Brand } from '@/components/ui/primitives'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { bookHref } from './links'

/**
 * Closing call to action: book (optionally a specific service), WhatsApp or call.
 * Deep green panel; the Derma variant warms the glow with gold.
 */
export async function CtaBand({
  service,
  brand = 'both',
  title,
  lead,
  bookLabel,
  className,
}: {
  service?: string
  brand?: Brand
  title?: string
  lead?: string
  bookLabel?: string
  className?: string
}) {
  const [locale, t, clinic, site] = await Promise.all([getLocale(), getDictionary(), getClinic(), getSiteSettings()])
  const c = t.pages.shared.cta
  return (
    <section className={cn('py-14 md:py-20', className)}>
      <div className="kd-container">
        <div className="relative overflow-hidden rounded-[1.75rem] bg-green-950 px-6 py-12 text-white sm:px-10 md:px-14 md:py-16">
          <div
            aria-hidden
            className={cn(
              'pointer-events-none absolute -top-24 -right-24 size-[24rem] rounded-full blur-3xl',
              brand === 'derma' ? 'bg-gold-500/25' : 'bg-green-600/35',
            )}
          />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 size-[20rem] rounded-full bg-gold-500/10 blur-3xl" />
          <BotanicalSprig className="absolute -right-6 -bottom-20 hidden h-[22rem] rotate-[24deg] text-white/[0.06] md:block" />
          <div className="relative grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-white p-1">
                  <Emblem size={36} />
                </span>
                <LeafDivider tone="light" />
              </div>
              <h2 className="mt-6 max-w-2xl text-[2rem] leading-[1.1] font-medium text-white sm:text-[2.4rem] md:text-[2.75rem]">
                {title ?? c.title}
              </h2>
              <p className="mt-4 max-w-xl text-[1.02rem] leading-relaxed text-white/75">{lead ?? c.lead}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:col-span-4 lg:flex-col lg:items-stretch">
              <ButtonLink href={bookHref(locale, service)} variant="gold" size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
                {bookLabel ?? c.book}
              </ButtonLink>
              <ButtonLink
                href={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
                variant="light"
                size="lg"
                icon={<WhatsAppIcon size={18} className="text-[#1fa855]" />}
              >
                {c.whatsapp}
              </ButtonLink>
              <a
                href={telLink(clinic.phone)}
                className="inline-flex h-13 items-center justify-center gap-2 rounded-full border border-white/25 px-8 font-semibold text-white transition-colors hover:border-white/60 hover:bg-white/5"
              >
                <Phone aria-hidden className="size-[18px]" />
                {c.call}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
