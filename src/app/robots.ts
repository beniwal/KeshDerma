import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/config/site'

/** Crawl everything public; keep the admin panel, APIs and per-patient pages out of search. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api', '/*/appointment/', '/*/pay/', '/*/feedback'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
