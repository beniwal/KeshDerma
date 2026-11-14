import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { getClinic } from '@/lib/settings'
import { pageMetadata, withCity } from '@/lib/seo/metadata'
import { PillarPage } from '@/components/marketing/PillarPage'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic] = await Promise.all([getLocale(), getDictionary(), getClinic()])
  const m = t.pages.skin.meta
  return pageMetadata({
    locale,
    path: '/skin-care',
    title: withCity(m.title, clinic.address.city),
    description: withCity(m.description, clinic.address.city),
  })
}

export default function SkinCarePage() {
  return <PillarPage brand="derma" />
}
