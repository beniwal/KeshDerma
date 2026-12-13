import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { findSection, TEXT_GROUPS } from '@/lib/site-text/catalog'
import { PageHeader } from '@/components/admin/ui'
import { saveTextSection } from '../../actions'
import { editorUnits, valuesFor } from '../../data'
import { TextSectionForm } from '../../TextSectionForm'

export const metadata: Metadata = { title: 'Edit website text' }
export const instant = false

export default async function WebsiteTextSection({ params }: PageProps<'/admin/content/text/[group]/[section]'>) {
  await requireRole('content')
  const { group, section: name } = await params
  const section = findSection(group, name)
  if (!section) notFound()
  const groupInfo = TEXT_GROUPS.find((g) => g.id === section.group)
  const { initial, originals } = await valuesFor(section.units)

  return (
    <>
      <Link href="/admin/content/text" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-green-800">
        <ArrowLeft className="size-4" aria-hidden /> Website text
      </Link>
      <PageHeader
        title={section.label}
        description={`${groupInfo?.label ?? ''}. Empty text goes back to the original. Text in {curly brackets} is filled in by the website, so keep it as it is.`}
      />
      {section.id === 'pages.doctor' && (
        <p className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          The doctor’s details (position, education, research, awards, expertise and philosophy) are on the{' '}
          <Link href="/admin/content/doctor" className="font-semibold underline">
            Doctor profile
          </Link>{' '}
          page.
        </p>
      )}
      <TextSectionForm action={saveTextSection.bind(null, section.group, section.name)} units={editorUnits(section)} initial={initial} originals={originals} />
    </>
  )
}
