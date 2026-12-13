/**
 * Cache tags for `'use cache'` functions. Admin mutations call `updateTag(...)` (server actions)
 * or `revalidateTag(tag, 'max')` (route handlers / cron) with the same tag.
 */
export const TAGS = {
  settings: 'settings',
  doctors: 'doctors',
  services: 'services',
  contentPages: 'content-pages',
  contentPage: (type: string, slug: string) => `content-page:${type}:${slug}`,
  blog: 'blog',
  blogPost: (slug: string) => `blog-post:${slug}`,
  blogCategories: 'blog-categories',
  testimonials: 'testimonials',
  reviews: 'google-reviews',
  results: 'results',
  media: 'media',
  siteText: 'site-text',
} as const
