import type { Metadata } from 'next'
import { ShieldCheck } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic } from '@/lib/settings'
import { getGalleryMedia } from '@/lib/data/media'
import { tx } from '@/lib/i18n-text'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { ButtonLink } from '@/components/ui/Button'
import { Section } from '@/components/ui/primitives'
import { Emblem } from '@/components/ui/brand'
import { PageHero } from '@/components/marketing/PageHero'
import { GalleryBrowser, type GalleryItem } from '@/components/marketing/GalleryBrowser'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.gallery.meta
  return pageMetadata({ locale, path: '/gallery', title: m.title, description: withCity(m.description, placeOf(clinic)), keywords: m.keywords })
}

export default async function GalleryPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const media = await getGalleryMedia()
  const p = t.pages.gallery
  const shared = t.pages.shared
  const items: GalleryItem[] = media.map((m) => {
    const caption = tx(m.caption, locale)
    return {
      id: m.id,
      src: m.url,
      width: m.width ?? 1200,
      height: m.height ?? 900,
      alt: tx(m.alt, locale) || caption || p.title,
      caption,
      album: m.album,
    }
  })

  return (
    <>
      <PageHero
        locale={locale}
        crumbs={[{ name: t.common.nav.gallery, path: '/gallery' }]}
        homeLabel={shared.home}
        breadcrumbLabel={shared.breadcrumb}
        eyebrow={p.eyebrow}
        title={p.title}
        lead={p.lead}
        compact
      />
      <Section className="pt-10 md:pt-14">
        {items.length > 0 ? (
          <GalleryBrowser
            items={items}
            labels={{
              all: p.all,
              filterLabel: p.filterLabel,
              open: p.open,
              close: p.close,
              prev: p.prev,
              next: p.next,
              counter: p.counter,
              dialogLabel: p.dialogLabel,
              albums: p.albums,
            }}
          />
        ) : (
          <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-dashed border-line-strong bg-paper px-6 py-14 text-center md:py-20">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 mx-auto size-[22rem] rounded-full bg-gold-50 blur-3xl" />
            <div className="relative">
              <span className="mx-auto flex size-20 items-center justify-center rounded-full border border-gold-200 bg-white shadow-soft">
                <Emblem size={52} />
              </span>
              <h2 className="mt-6 text-[2rem] font-medium text-green-950 md:text-[2.4rem]">{p.emptyTitle}</h2>
              <p className="mx-auto mt-3 max-w-lg leading-relaxed text-muted">{p.emptyText}</p>
              <div className="mt-7 flex justify-center">
                <ButtonLink href={href(locale, '/contact')} variant="outline" arrow>
                  {t.common.contact.visitUs}
                </ButtonLink>
              </div>
            </div>
          </div>
        )}
        <p className="mt-10 flex items-start gap-3 text-[0.9rem] leading-relaxed text-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" strokeWidth={1.7} />
          {p.patientNote}
        </p>
      </Section>
    </>
  )
}
