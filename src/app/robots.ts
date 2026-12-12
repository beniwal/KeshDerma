import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/config/site'

/**
 * Crawl everything public; keep the admin panel and APIs out. Per-patient pages (appointment, pay,
 * feedback, booking steps) are left crawlable on purpose: they send `noindex`, and a crawler can
 * only see that tag on a page it is allowed to fetch. Blocking them here would let a shared link
 * be indexed without its content.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
