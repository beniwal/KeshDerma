import type { Metadata } from 'next'
import { ChevronDown, Mail, Phone } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { format, type Vars } from '@/i18n/translate'
import { getBookingSettings, getClinic } from '@/lib/settings'
import { formatPhone } from '@/lib/format'
import { telLink } from '@/lib/phone'
import { pageMetadata } from '@/lib/seo/metadata'
import { DashList } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import { PageHero } from './PageHero'
import { addressLine } from './links'

export type LegalDoc = 'privacy' | 'terms' | 'refunds' | 'disclaimer' | 'accountDeletion'

const PATHS: Record<LegalDoc, string> = {
  privacy: '/privacy',
  terms: '/terms',
  refunds: '/refund-policy',
  disclaimer: '/medical-disclaimer',
  accountDeletion: '/account/delete',
}

async function legalVars(): Promise<Vars> {
  const [clinic, booking] = await Promise.all([getClinic(), getBookingSettings()])
  return {
    clinic: clinic.legalName || clinic.name,
    address: addressLine(clinic.address),
    email: clinic.email,
    phone: formatPhone(clinic.phone),
    city: clinic.address.city,
    state: clinic.address.state,
    holdMinutes: booking.holdMinutes,
    cancelCutoffHours: booking.cancelCutoffHours,
    rescheduleCutoffHours: booking.rescheduleCutoffHours,
    fullRefundBeforeHours: booking.fullRefundBeforeHours,
    lateCancelRefundPercent: booking.lateCancelRefundPercent,
  }
}

export async function legalMetadata(doc: LegalDoc): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const m = t.pages[doc].meta
  return pageMetadata({ locale, path: PATHS[doc], title: m.title, description: m.description })
}

/**
 * Bilingual policy page: title, effective date, an "On this page" index (sticky on desktop) and
 * numbered sections. Clinic facts and booking-policy numbers are filled in from settings.
 */
export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [vars, clinic] = await Promise.all([legalVars(), getClinic()])
  const d = t.pages[doc]
  const shared = t.pages.shared
  const legal = t.pages.legal
  const navLabel = {
    privacy: t.common.footer.privacy,
    terms: t.common.footer.terms,
    refunds: t.common.footer.refunds,
    disclaimer: t.common.footer.disclaimer,
    accountDeletion: t.pages.accountDeletion.title,
  }[doc]
  const sections = d.sections.map((s, i) => ({
    id: `section-${i + 1}`,
    title: format(s.title, vars),
    body: s.body.map((b) => format(b, vars)),
    items: s.items.map((it) => format(it, vars)),
  }))
  const [contactBefore, contactAfter] = legal.contactText.split('{email}')

  return (
    <>
      <PageHero
        locale={locale}
        crumbs={[{ name: navLabel, path: PATHS[doc] }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        eyebrow={format(shared.updated, { date: legal.effective })}
        title={d.title}
        lead={format(d.lead, vars)}
        compact
      />
      <div className="kd-container grid gap-10 py-12 md:py-16 lg:grid-cols-12 lg:gap-14">
        <div className="lg:col-span-4">
          {/* Phones: collapsible index. Desktop: sticky index. */}
          <details className="group rounded-[var(--radius-card)] border border-line bg-paper lg:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span className="kd-eyebrow text-gold-700">{shared.onThisPage}</span>
              <ChevronDown aria-hidden className="size-4 text-muted transition-transform group-open:rotate-180" />
            </summary>
            <nav aria-label={shared.onThisPage} className="border-t border-line px-3 pt-2 pb-4">
              <Toc sections={sections} />
            </nav>
          </details>
          <nav aria-label={shared.onThisPage} className="hidden rounded-[var(--radius-card)] border border-line bg-paper p-5 lg:sticky lg:top-28 lg:block">
            <p className="kd-eyebrow px-2 text-gold-700">{shared.onThisPage}</p>
            <div className="mt-3">
              <Toc sections={sections} />
            </div>
          </nav>
        </div>

        <article className="min-w-0 lg:col-span-8">
          {sections.map((s, i) => {
            const highlight = doc === 'refunds' && i === 0
            return (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-28 border-b border-line py-8 first:pt-0 last:border-b-0">
                <h2 id={`${s.id}-h`} className="flex items-baseline gap-4 text-[1.7rem] leading-tight font-medium text-green-950 md:text-[1.95rem]">
                  <span className="kd-numeral text-[1.4rem] text-gold-600" aria-hidden>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {s.title}
                </h2>
                <div className="mt-4 space-y-4 text-[1.02rem] leading-[1.8] text-ink/85">
                  {s.body.slice(0, 1).map((b, j) => (
                    <p key={j}>{b}</p>
                  ))}
                  {s.items.length > 0 && (
                    <div className={cn(highlight && 'rounded-[var(--radius-card)] border border-gold-200 bg-gold-50/70 p-5 md:p-6')}>
                      <DashList items={s.items} />
                    </div>
                  )}
                  {s.body.slice(1).map((b, j) => (
                    <p key={j}>{b}</p>
                  ))}
                </div>
              </section>
            )
          })}

          <aside className="mt-6 rounded-[var(--radius-card)] border border-line bg-cream p-6 md:p-8">
            <h2 className="text-[1.6rem] font-medium text-green-950">{legal.contactTitle}</h2>
            <p className="mt-3 leading-relaxed text-ink/80">
              {format(contactBefore ?? '', vars)}
              <a href={`mailto:${clinic.email}`} className="font-semibold text-green-800 underline decoration-gold-400 underline-offset-4">
                {clinic.email}
              </a>
              {format(contactAfter ?? '', vars)}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={`mailto:${clinic.email}`}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-green-900 hover:border-green-700"
              >
                <Mail aria-hidden className="size-4" />
                {t.common.contact.email}
              </a>
              <a
                href={telLink(clinic.phone)}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-paper px-4 text-sm font-semibold text-green-900 hover:border-green-700"
              >
                <Phone aria-hidden className="size-4" />
                {formatPhone(clinic.phone)}
              </a>
            </div>
          </aside>
        </article>
      </div>
    </>
  )
}

function Toc({ sections }: { sections: { id: string; title: string }[] }) {
  return (
    <ol className="space-y-0.5 text-[0.92rem]">
      {sections.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="flex items-baseline gap-3 rounded-lg px-2 py-1.5 text-ink/75 transition-colors hover:bg-ivory hover:text-green-900">
            <span className="kd-numeral w-5 shrink-0 text-right text-[1.05rem] text-gold-600">{i + 1}</span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  )
}
