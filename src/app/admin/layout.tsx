import type { Metadata, Viewport } from 'next'
import { Cormorant_Garamond, Manrope } from 'next/font/google'
import '../globals.css'

const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-cormorant', display: 'swap' })
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' })

// The admin panel is per-user and request-time by nature; it does not need a static shell.
export const instant = false

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s · KeshDerma Admin' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#0b3d1b' }

export default function AdminRootLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`kd-admin ${cormorant.variable} ${manrope.variable}`}>
      <body className="min-h-dvh bg-ivory text-ink">{children}</body>
    </html>
  )
}
