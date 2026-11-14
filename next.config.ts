import type { NextConfig } from 'next'

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
]

const nextConfig: NextConfig = {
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
    globalNotFound: true,
  },
  // PDF rendering uses Node APIs and native font handling, and better-sqlite3 is a native module:
  // keep both out of the bundle.
  serverExternalPackages: ['@react-pdf/renderer', 'better-sqlite3'],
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
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default nextConfig
