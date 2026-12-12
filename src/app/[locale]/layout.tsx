import type { Metadata, Viewport } from 'next'
import { Cormorant_Garamond, Manrope, Mukta, Tiro_Devanagari_Hindi } from 'next/font/google'
import { SITE_URL } from '@/config/site'
import { localeLabels, locales } from '@/i18n/config'
import { getSiteSettings } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { parseKeywords } from '@/lib/seo/metadata'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { SiteHeader } from '@/components/site/SiteHeader'
import { SiteFooter } from '@/components/site/SiteFooter'
import { SiteContactActions } from '@/components/site/SiteContactActions'
import { Analytics } from '@/components/site/Analytics'
import '../globals.css'

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
})
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' })
// Devanagari faces are not preloaded: the browser fetches them only when Hindi text appears.
const tiro = Tiro_Devanagari_Hindi({
  subsets: ['devanagari'],
  weight: '400',
  variable: '--font-tiro',
  display: 'swap',
  preload: false,
})
const mukta = Mukta({
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mukta',
  display: 'swap',
  preload: false,
})

export async function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export const viewport: Viewport = {
  themeColor: '#0b3d1b',
  width: 'device-width',
  initialScale: 1,
}

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, site] = await Promise.all([getLocale(), getDictionary(), getSiteSettings()])
  const title = locale === 'hi' ? 'केशडर्मा क्लिनिक – आयुर्वेदिक बाल व त्वचा देखभाल' : 'KeshDerma Clinic – Ayurvedic Hair & Skin Care'
  const keywords = parseKeywords(tx(site.seo.keywords, locale))
  const { googleVerification: google, bingVerification: bing } = site.seo
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s | ${locale === 'hi' ? 'केशडर्मा क्लिनिक' : 'KeshDerma Clinic'}` },
    description: t.common.footer.about,
    ...(keywords.length ? { keywords } : {}),
    applicationName: 'KeshDerma Clinic',
    authors: [{ name: 'KeshDerma Clinic', url: SITE_URL }],
    publisher: 'KeshDerma Clinic',
    category: 'health',
    manifest: '/manifest.webmanifest',
    formatDetection: { telephone: false },
    // Pages override these with their own; this is the fallback for any page that sets none.
    openGraph: { type: 'website', siteName: 'KeshDerma Clinic', locale: localeLabels[locale].og, title, description: t.common.footer.about },
    twitter: { card: 'summary_large_image', title, description: t.common.footer.about },
    ...(google || bing ? { verification: { ...(google ? { google } : {}), ...(bing ? { other: { 'msvalidate.01': bing } } : {}) } } : {}),
  }
}

export default async function LocaleLayout({ children }: LayoutProps<'/[locale]'>) {
  const locale = await getLocale()
  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${cormorant.variable} ${manrope.variable} ${tiro.variable} ${mukta.variable}`}
    >
      <body className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        <SiteContactActions />
        <Analytics />
      </body>
    </html>
  )
}
