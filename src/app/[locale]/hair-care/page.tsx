import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic } from '@/lib/settings'
import { pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { PillarPage } from '@/components/marketing/PillarPage'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.hair.meta
  return pageMetadata({
    locale,
    path: '/hair-care',
    title: withCity(m.title, placeOf(clinic)),
    description: withCity(m.description, placeOf(clinic)),
    keywords: m.keywords,
  })
}

export default function HairCarePage() {
  return <PillarPage brand="kesh" />
}
