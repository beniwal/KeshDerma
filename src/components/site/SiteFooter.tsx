import Link from 'next/link'
import { cacheLife } from 'next/cache'
import { Mail, MapPin, Phone, Clock, Video } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { formatHHMM, formatPhone } from '@/lib/format'
import { telLink, waLink } from '@/lib/phone'
import { Emblem, Wordmark } from '@/components/ui/brand'
import { LeafDivider } from '@/components/ui/primitives'
import { FacebookIcon, InstagramIcon, WhatsAppIcon, YouTubeIcon } from '@/components/ui/brand-icons'
import { fullNav } from './nav'

async function CurrentYear() {
  'use cache'
  cacheLife('days')
  return <>{new Date().getFullYear()}</>
}

export async function SiteFooter() {
  const locale = await getLocale()
  const t = await getDictionary()
  const clinic = await getClinic()
  const site = await getSiteSettings()
  const nav = fullNav(t.common.nav)
  const quick = nav.filter((n) => ['about', 'doctor', 'results', 'testimonials', 'blog', 'gallery', 'contact'].includes(n.key))
  const care = nav.filter((n) => ['hair', 'skin', 'conditions', 'treatments', 'tests'].includes(n.key))
  const social = [
    { url: clinic.social.instagram, label: 'Instagram', Icon: InstagramIcon },
    { url: clinic.social.facebook, label: 'Facebook', Icon: FacebookIcon },
    { url: clinic.social.youtube, label: 'YouTube', Icon: YouTubeIcon },
  ].filter((s) => s.url)

  return (
    <footer className="relative overflow-hidden bg-green-950 text-white/85">
      <div aria-hidden className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-gold-500/10 blur-3xl" />
      <div className="kd-container relative grid gap-12 py-16 md:grid-cols-12 md:py-20">
        <div className="md:col-span-4">
          <Link href={href(locale)} className="inline-flex items-center gap-3" aria-label={t.common.a11y.logo}>
            <span className="rounded-full bg-white p-1.5">
              <Emblem size={52} />
            </span>
            <Wordmark inverted />
          </Link>
          <p className="mt-6 max-w-sm leading-relaxed text-white/75">{t.common.footer.about}</p>
          <p className="mt-4 font-[family-name:var(--font-deva-display)] text-lg text-gold-400" lang="hi">
            {t.common.brand.taglineHi}
          </p>
          <LeafDivider tone="light" className="mt-6" />
          {social.length > 0 && (
            <div className="mt-6 flex gap-3" aria-label={t.common.footer.follow}>
              {social.map(({ url, label, Icon }) => (
                <a
                  key={label}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="flex size-10 items-center justify-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-gold-400 hover:text-gold-400"
                >
                  <Icon size={18} />
                </a>
              ))}
            </div>
          )}
        </div>

        <FooterList title={t.common.footer.care} className="md:col-span-2">
          {care.map((n) => (
            <li key={n.key}>
              <Link href={href(locale, n.path)} className="hover:text-gold-400">
                {n.label}
              </Link>
            </li>
          ))}
        </FooterList>

        <FooterList title={t.common.footer.quickLinks} className="md:col-span-2">
          {quick.map((n) => (
            <li key={n.key}>
              <Link href={href(locale, n.path)} className="hover:text-gold-400">
                {n.label}
              </Link>
            </li>
          ))}
        </FooterList>

        <div className="md:col-span-4">
          <h2 className="kd-eyebrow mb-5 text-gold-400" style={{ fontFamily: 'inherit' }}>
            {t.common.contact.visitUs}
          </h2>
          <ul className="space-y-4 text-[0.95rem]">
            {clinic.onlineOnly ? (
              <li className="flex gap-3">
                <Video className="mt-0.5 size-[18px] shrink-0 text-gold-400" aria-hidden />
                <Link href={href(locale, '/book')} className="hover:text-gold-400">
                  {t.common.footer.online}
                </Link>
              </li>
            ) : (
              <li className="flex gap-3">
                <MapPin className="mt-0.5 size-[18px] shrink-0 text-gold-400" aria-hidden />
                <a href={clinic.mapUrl} target="_blank" rel="noopener noreferrer" className="hover:text-gold-400">
                  {[clinic.address.line1, clinic.address.line2, clinic.address.city, clinic.address.pincode].filter(Boolean).join(', ')}
                </a>
              </li>
            )}
            <li className="flex gap-3">
              <Phone className="mt-0.5 size-[18px] shrink-0 text-gold-400" aria-hidden />
              <a href={telLink(clinic.phone)} className="hover:text-gold-400">
                {formatPhone(clinic.phone)}
              </a>
            </li>
            <li className="flex gap-3">
              <WhatsAppIcon size={18} className="mt-0.5 shrink-0 text-gold-400" />
              <a
                href={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400"
              >
                {formatPhone(clinic.whatsapp)}
              </a>
            </li>
            <li className="flex gap-3">
              <Mail className="mt-0.5 size-[18px] shrink-0 text-gold-400" aria-hidden />
              <a href={`mailto:${clinic.email}`} className="break-all hover:text-gold-400">
                {clinic.email}
              </a>
            </li>
            <li className="flex gap-3">
              <Clock className="mt-0.5 size-[18px] shrink-0 text-gold-400" aria-hidden />
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {clinic.hours.map((h, i) => (
                  <div key={i} className="contents">
                    <dt className="text-white/65">{tx(h.days, locale)}</dt>
                    <dd>
                      {h.open && h.close
                        ? `${formatHHMM(h.open, locale)} – ${formatHHMM(h.close, locale)}`
                        : t.common.contact.closed}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="kd-container flex flex-col gap-4 py-6 text-[0.8rem] text-white/55 md:flex-row md:items-center md:justify-between">
          <p className="max-w-2xl">{t.common.disclaimer.short}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            <li><Link className="hover:text-gold-400" href={href(locale, '/privacy')}>{t.common.footer.privacy}</Link></li>
            <li><Link className="hover:text-gold-400" href={href(locale, '/terms')}>{t.common.footer.terms}</Link></li>
            <li><Link className="hover:text-gold-400" href={href(locale, '/refund-policy')}>{t.common.footer.refunds}</Link></li>
            <li><Link className="hover:text-gold-400" href={href(locale, '/medical-disclaimer')}>{t.common.footer.disclaimer}</Link></li>
          </ul>
        </div>
        <div className="kd-container pb-24 text-[0.8rem] text-white/45 md:pb-8">
          © <CurrentYear /> {clinic.legalName}. {t.common.footer.rights}
        </div>
      </div>
    </footer>
  )
}

function FooterList({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h2 className="kd-eyebrow mb-5 text-gold-400" style={{ fontFamily: 'inherit' }}>
        {title}
      </h2>
      <ul className="space-y-3 text-[0.95rem]">{children}</ul>
    </div>
  )
}
