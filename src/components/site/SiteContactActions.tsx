import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { telLink, waNumber } from '@/lib/phone'
import { FloatingContact, MobileActionBar } from './ContactActions'

/** Server wrapper that feeds clinic settings into the floating/bottom contact actions. */
export async function SiteContactActions() {
  const locale = await getLocale()
  const t = await getDictionary()
  const clinic = await getClinic()
  const site = await getSiteSettings()
  const common = {
    waBase: `https://wa.me/${waNumber(clinic.whatsapp)}`,
    waText: tx(site.whatsappMessage, locale),
    topicLabel: t.common.contact.regarding,
    tel: telLink(clinic.phone),
    labels: {
      call: t.common.cta.call,
      whatsapp: t.common.cta.whatsapp,
      book: t.common.nav.bookShort,
      waAria: t.common.a11y.whatsappFloating,
      callAria: t.common.a11y.callFloating,
    },
  }
  return (
    <>
      <MobileActionBar {...common} bookHref={href(locale, '/book')} />
      <FloatingContact {...common} />
    </>
  )
}
