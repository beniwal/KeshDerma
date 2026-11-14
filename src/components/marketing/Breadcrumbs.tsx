import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { JsonLd, breadcrumbLd } from '@/lib/seo/jsonld'
import { localizedUrl } from '@/lib/seo/metadata'
import { cn } from '@/components/ui/cn'

export type Crumb = { name: string; path: string }

/** Visible breadcrumb trail plus BreadcrumbList JSON-LD. The home crumb is added automatically. */
export function Breadcrumbs({
  locale,
  items,
  homeLabel,
  label,
  className,
}: {
  locale: Locale
  items: Crumb[]
  homeLabel: string
  label: string
  className?: string
}) {
  const all: Crumb[] = [{ name: homeLabel, path: '/' }, ...items]
  return (
    <>
      <nav aria-label={label} className={className}>
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.8rem] text-muted">
          {all.map((c, i) => {
            const last = i === all.length - 1
            return (
              <li key={c.path} className="flex items-center gap-1.5">
                {i > 0 && <ChevronRight aria-hidden className="size-3.5 text-subtle" />}
                {last ? (
                  <span aria-current="page" className="text-ink/80">
                    {c.name}
                  </span>
                ) : (
                  <Link href={href(locale, c.path)} className={cn('transition-colors hover:text-green-800')}>
                    {c.name}
                  </Link>
                )}
              </li>
            )
          })}
        </ol>
      </nav>
      <JsonLd data={breadcrumbLd(all.map((c) => ({ name: c.name, url: localizedUrl(locale, c.path) })))} />
    </>
  )
}
