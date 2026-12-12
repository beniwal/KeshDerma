import type { NextConfig } from 'next'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  // The parts of a Content-Security-Policy that cannot break a page: no framing by other sites, no
  // plugins, and no <base> tag pointing relative URLs elsewhere. Script and style sources are not
  // restricted yet (that needs nonces for Next's inline scripts plus Razorpay, Turnstile, analytics
  // and Maps allow-listed, and testing against each).
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  experimental: {
    authInterrupts: true,
    // The booking form can carry up to three photos of the concern (downsized in the browser to a
    // few hundred KB each; larger when sent without JavaScript).
    serverActions: { bodySizeLimit: '12mb' },
    globalNotFound: true,
  },
  // PDF rendering uses Node APIs and native font handling, and the MySQL driver keeps its own
  // connection pool: keep both out of the bundle.
  serverExternalPackages: ['@react-pdf/renderer', 'mysql2'],
  // Files read with fs at request time (invoice PDFs, social preview images).
  outputFileTracingIncludes: {
    '/**': ['src/lib/invoices/fonts/*.ttf', 'src/lib/blog/og/fonts/*.ttf', 'public/brand/emblem-128.png'],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    // Uploaded images are local (/uploads/…); these are the remote ones.
    remotePatterns: [
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Webhooks, cron jobs and invoice downloads are never search results.
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ]
  },
}

export default nextConfig
