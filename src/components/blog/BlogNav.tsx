import Link from 'next/link'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { tx } from '@/lib/i18n-text'
import { brandAccent } from '@/components/ui/primitives'
import { cn } from '@/components/ui/cn'
import type { BlogCategory } from '@/lib/data/blog'

const chip =
  'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[0.78rem] font-semibold uppercase tracking-[0.14em] whitespace-nowrap transition-colors'

/**
 * Horizontal category chips. Each chip is a real link (/blog/category/<slug>, "All" goes to /blog),
 * so filtering works without JavaScript and every category has its own indexable URL.
 */
export async function CategoryChips({ categories, active, locale }: { categories: BlogCategory[]; active: string | null; locale: Locale }) {
  const t = (await dictionaryFor(locale)).blog.list
  const items = [
    { key: 'all', label: t.all, href: href(locale, '/blog'), dot: null as string | null },
    ...categories.map((c) => ({ key: c.slug, label: tx(c.name, locale), href: href(locale, `/blog/category/${c.slug}`), dot: brandAccent[c.brand].dot })),
  ]
  const current = active ?? 'all'
  return (
    <nav aria-label={t.categoriesLabel} className="-mx-5 md:mx-0">
      <ul className="kd-scroll-x gap-2 px-5 pb-1 md:flex-wrap md:overflow-visible md:px-0">
        {items.map((it) => {
          const on = it.key === current
          return (
            <li key={it.key}>
              <Link
                href={it.href}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  chip,
                  on ? 'border-green-900 bg-green-900 text-white' : 'border-line bg-paper text-ink hover:border-green-700 hover:text-green-900',
                )}
              >
                {it.dot && <span aria-hidden className={cn('size-1.5 rounded-full', on ? 'bg-gold-400' : it.dot)} />}
                {it.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** Link-based pagination (/blog/page/2): plain links, so it works without JavaScript and is crawlable. */
export async function BlogPagination({ page, pages, basePath, locale }: { page: number; pages: number; basePath: string; locale: Locale }) {
  if (pages <= 1) return null
  const t = (await dictionaryFor(locale)).blog.list
  const link = (p: number) => (p <= 1 ? basePath : `${basePath}/page/${p}`)
  const btn = 'inline-flex h-11 items-center gap-1.5 rounded-full border px-5 text-sm font-semibold transition-colors'
  return (
    <nav aria-label={t.paginationLabel} className="mt-14 flex flex-col items-center gap-5 sm:flex-row sm:justify-between">
      <div className="order-2 sm:order-1">
        {page > 1 ? (
          <Link href={link(page - 1)} rel="prev" className={cn(btn, 'border-line-strong bg-paper text-ink hover:border-green-700')}>
            <ChevronLeft aria-hidden className="size-4" /> {t.newer}
          </Link>
        ) : (
          <span aria-hidden className="hidden sm:block sm:w-32" />
        )}
      </div>
      <ol className="order-1 flex items-center gap-1.5 sm:order-2">
        {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
          <li key={p}>
            <Link
              href={link(p)}
              aria-current={p === page ? 'page' : undefined}
              aria-label={format(t.pageOf, { page: p, pages })}
              className={cn(
                'kd-numeral inline-flex size-11 items-center justify-center rounded-full text-xl transition-colors',
                p === page ? 'bg-green-900 text-white' : 'text-ink hover:bg-cream',
              )}
            >
              {p}
            </Link>
          </li>
        ))}
      </ol>
      <div className="order-3">
        {page < pages ? (
          <Link href={link(page + 1)} rel="next" className={cn(btn, 'border-green-900 bg-green-900 text-white hover:bg-green-800')}>
            {t.older} <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : (
          <span aria-hidden className="hidden sm:block sm:w-32" />
        )}
      </div>
    </nav>
  )
}

/** GET search form (/blog/search?q=…). Plain HTML form: no JavaScript needed. */
export async function BlogSearchForm({ locale, defaultValue, className }: { locale: Locale; defaultValue?: string; className?: string }) {
  const t = (await dictionaryFor(locale)).blog.search
  return (
    <form action={href(locale, '/blog/search')} method="get" role="search" className={cn('relative w-full max-w-md', className)}>
      <label htmlFor="blog-q" className="sr-only">
        {t.label}
      </label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle" />
      <input
        id="blog-q"
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={t.placeholder}
        minLength={2}
        maxLength={80}
        className="h-12 w-full rounded-full border border-line-strong bg-paper pr-28 pl-11 text-[0.95rem] text-ink placeholder:text-subtle focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none"
      />
      <button type="submit" className="absolute top-1.5 right-1.5 h-9 rounded-full bg-green-800 px-5 text-sm font-semibold text-white hover:bg-green-900">
        {t.submit}
      </button>
    </form>
  )
}
