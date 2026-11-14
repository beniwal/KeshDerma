'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { localeLabels, withLocale, LOCALE_COOKIE, type Locale } from '@/i18n/config'
import { cn } from '@/components/ui/cn'

const pill =
  'flex h-10 items-center rounded-full border border-line bg-white p-1 text-[0.8rem] font-semibold shadow-[inset_0_1px_0_rgba(0,0,0,0.02)]'

function Option({ code, active, to }: { code: Locale; active: boolean; to: string }) {
  return (
    <Link
      href={to}
      hrefLang={localeLabels[code].intl}
      lang={code}
      aria-current={active ? 'true' : undefined}
      onClick={() => {
        // Remember the choice so "/" and un-prefixed links open in this language next time.
        document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`
      }}
      className={cn(
        'flex h-8 min-w-9 items-center justify-center rounded-full px-2 transition-colors',
        active ? 'bg-green-900 text-white' : 'text-ink/70 hover:text-green-900',
      )}
    >
      {localeLabels[code].short}
    </Link>
  )
}

/** EN / हिं switch that keeps the reader on the same page. */
export function LanguageToggle({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname()
  return (
    <div className={pill} role="group" aria-label={label}>
      <Option code="en" active={locale === 'en'} to={withLocale(pathname, 'en')} />
      <Option code="hi" active={locale === 'hi'} to={withLocale(pathname, 'hi')} />
    </div>
  )
}

/** Static fallback rendered in the prerendered shell (links to each language's home page). */
export function LanguageToggleFallback({ locale }: { locale: Locale }) {
  return (
    <div className={pill}>
      <Option code="en" active={locale === 'en'} to="/en" />
      <Option code="hi" active={locale === 'hi'} to="/hi" />
    </div>
  )
}
