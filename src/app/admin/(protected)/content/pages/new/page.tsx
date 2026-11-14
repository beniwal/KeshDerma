import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { getClinicFresh } from '@/lib/settings'
import { PageHeader } from '@/components/admin/ui'
import { PAGE_TYPES } from '@/components/content/schema'
import { PageEditor } from '../PageEditor'
import { blankEditorPage, relatedOptions } from '../data'

export const metadata: Metadata = { title: 'New page' }
export const instant = false

export default async function NewContentPage({ searchParams }: PageProps<'/admin/content/pages/new'>) {
  await requireRole('content')
  const sp = await searchParams
  const type = PAGE_TYPES.find((t) => t === sp.type) ?? 'condition'
  const locale = sp.locale === 'hi' ? 'hi' : 'en'
  const [options, clinic] = await Promise.all([relatedOptions(), getClinicFresh()])
  return (
    <>
      <PageHeader
        back={{ href: '/admin/content/pages', label: 'Pages' }}
        title="New page"
        description="Saved as a draft. Publish it once a doctor has reviewed the medical content."
      />
      <PageEditor initial={blankEditorPage(type, locale)} options={options} city={clinic.address.city} />
    </>
  )
}
