import Link from 'next/link'
import { Suspense } from 'react'
import { CalendarDays } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getSiteSettings } from '@/lib/settings'
import { tx } from '@/lib/i18n-text'
import { Emblem, Wordmark } from '@/components/ui/brand'
import { ButtonLink } from '@/components/ui/Button'
import { primaryNav, fullNav } from './nav'
import { LanguageToggle, LanguageToggleFallback } from './LanguageToggle'
import { MobileMenu } from './MobileMenu'
import { NavLinks } from './NavLinks'

export async function SiteHeader() {
  const locale = await getLocale()
  const t = await getDictionary()
  const site = await getSiteSettings()
  const announcement = site.announcement ? tx(site.announcement, locale) : ''
  const nav = primaryNav(t.common.nav).map((n) => ({ ...n, href: href(locale, n.path) }))
  const all = fullNav(t.common.nav).map((n) => ({ ...n, href: href(locale, n.path) }))

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-white/92 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-green-900 focus:px-4 focus:py-2 focus:text-white"
      >
        {t.common.nav.skipToContent}
      </a>
      {announcement && (
        <p className="bg-green-900 px-4 py-2 text-center text-[0.82rem] font-medium text-white" role="status">
          {announcement}
        </p>
      )}
      <div className="kd-container flex h-[4.75rem] items-center gap-4 md:h-24">
        <Link href={href(locale)} className="flex shrink-0 items-center gap-2.5 md:gap-3" aria-label={t.common.a11y.logo}>
          <Emblem size={56} priority className="md:size-[72px]" />
          <span className="md:hidden">
            <Wordmark size="md" />
          </span>
          <span className="hidden md:block">
            <Wordmark size="header" />
          </span>
        </Link>

        <nav aria-label="Primary" className="ml-4 hidden min-w-0 flex-1 xl:block">
          <Suspense fallback={<NavLinks items={nav} />}>
            <NavLinks items={nav} highlight />
          </Suspense>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
          <Suspense fallback={<LanguageToggleFallback locale={locale} />}>
            <LanguageToggle locale={locale} label={t.common.language.label} />
          </Suspense>
          <ButtonLink
            href={href(locale, '/book')}
            size="sm"
            className="hidden h-10 px-5 sm:inline-flex"
            icon={<CalendarDays aria-hidden className="size-4" />}
          >
            {t.common.nav.book}
          </ButtonLink>
          <MobileMenu
            items={all}
            bookHref={href(locale, '/book')}
            labels={{
              open: t.common.nav.openMenu,
              close: t.common.nav.closeMenu,
              menu: t.common.nav.menu,
              book: t.common.nav.book,
              tagline: t.common.brand.tagline,
            }}
          />
        </div>
      </div>
    </header>
  )
}
