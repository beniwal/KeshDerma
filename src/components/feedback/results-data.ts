import 'server-only'
import { href, type Locale } from '@/i18n/config'
import { tx } from '@/lib/i18n-text'
import { listContent } from '@/lib/data/content'
import type { PublicResultCase } from '@/lib/data/feedback'
import type { ResultCardData } from './types'

/** Resolve cases for a locale, linking each to its published condition page when there is one. */
export async function resultCards(cases: PublicResultCase[], locale: Locale): Promise<ResultCardData[]> {
  if (!cases.length) return []
  const conditions = await listContent('condition', locale).catch(() => [])
  const bySlug = new Map(conditions.map((c) => [c.slug, c.title]))
  return cases.map((c) => {
    const conditionTitle = c.conditionSlug ? bySlug.get(c.conditionSlug) : undefined
    return {
      id: c.id,
      brand: c.brand,
      title: tx(c.title, locale),
      summary: c.summary ? tx(c.summary, locale) || null : null,
      durationWeeks: c.durationWeeks,
      beforeUrl: c.beforeUrl,
      afterUrl: c.afterUrl,
      condition:
        c.conditionSlug && conditionTitle
          ? { slug: c.conditionSlug, title: conditionTitle, href: href(locale, `/conditions/${c.conditionSlug}`) }
          : null,
    }
  })
}
