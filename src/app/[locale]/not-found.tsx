import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { ButtonLink } from '@/components/ui/Button'
import { LeafDivider } from '@/components/ui/primitives'

export default async function NotFound() {
  const locale = await getLocale()
  const t = await getDictionary()
  return (
    <section className="kd-container flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="kd-numeral text-7xl text-gold-600">404</p>
      <h1 className="mt-4 text-4xl text-green-950 md:text-5xl">{t.common.states.notFoundTitle}</h1>
      <LeafDivider className="mt-5 justify-center" />
      <p className="mt-4 max-w-md text-muted">{t.common.states.notFoundBody}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href={href(locale)}>{t.common.states.goHome}</ButtonLink>
        <ButtonLink href={href(locale, '/contact')} variant="outline" arrow>
          {t.common.nav.contact}
        </ButtonLink>
      </div>
    </section>
  )
}
