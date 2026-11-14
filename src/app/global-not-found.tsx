import type { Metadata } from 'next'
import { Cormorant_Garamond, Manrope } from 'next/font/google'
import Link from 'next/link'
import './globals.css'

const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-cormorant' })
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope' })

export const metadata: Metadata = {
  title: 'Page not found | KeshDerma Clinic',
  robots: { index: false },
}

/** Shown for URLs that match no route at all (both languages). */
export default function GlobalNotFound() {
  return (
    <html lang="en" className={`${cormorant.variable} ${manrope.variable}`}>
      <body className="flex min-h-dvh items-center justify-center bg-ivory px-6">
        <div className="max-w-md text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/emblem.png" alt="" width={88} height={88} className="mx-auto" />
          <p className="kd-numeral mt-6 text-7xl text-gold-600">404</p>
          <h1 className="mt-4 text-4xl text-green-950">Page not found</h1>
          <p className="mt-2 text-muted" lang="hi">
            पृष्ठ नहीं मिला
          </p>
          <p className="mt-4 text-muted">The page you are looking for has moved or does not exist.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/en" className="rounded-full bg-green-700 px-6 py-3 font-semibold text-white">
              Home
            </Link>
            <Link href="/hi" className="rounded-full border border-ink px-6 py-3 font-semibold text-ink" lang="hi">
              होम
            </Link>
          </div>
        </div>
      </body>
    </html>
  )
}
