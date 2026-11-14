import type { Metadata, Viewport } from 'next'
import { Cormorant_Garamond, Manrope, Mukta, Tiro_Devanagari_Hindi } from 'next/font/google'
import { SITE_URL } from '@/config/site'
import { locales } from '@/i18n/config'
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
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const t = await getDictionary()
  const title = locale === 'hi' ? 'केशडर्मा क्लिनिक – आयुर्वेदिक बाल व त्वचा देखभाल' : 'KeshDerma Clinic – Ayurvedic Hair & Skin Care'
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s | ${locale === 'hi' ? 'केशडर्मा क्लिनिक' : 'KeshDerma Clinic'}` },
    description: t.common.footer.about,
    applicationName: 'KeshDerma Clinic',
    manifest: '/manifest.webmanifest',
    formatDetection: { telephone: false },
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
