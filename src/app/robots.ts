import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/config/site'

/**
 * Crawl everything public; keep the admin panel and APIs out. Per-patient pages (appointment,
 * feedback, booking steps) are left crawlable on purpose: they send `noindex`, and a crawler can
 * only see that tag on a page it is allowed to fetch. Blocking them here would let a shared link
 * be indexed without its content.
 *
 * Payment links are the exception: loading one creates a Razorpay order, so crawlers stay off
 * them. They also send `noindex`, and are only ever shared privately with the patient.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/', '/*/pay/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
