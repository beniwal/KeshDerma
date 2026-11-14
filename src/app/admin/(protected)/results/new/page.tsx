import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { listContent } from '@/lib/data/content'
import { Card, PageHeader } from '@/components/admin/ui'
import { CaseDetailsForm } from '../forms'

export const metadata: Metadata = { title: 'New before / after case' }
export const instant = false

export default async function NewResultsCasePage() {
  await requireRole('results')
  const conditions = await listContent('condition', 'en').catch(() => [])
  return (
    <>
      <PageHeader
        title="New case"
        description="Start with the details. Photos and the signed consent form are added on the next screen and stay private until you publish."
        back={{ href: '/admin/results', label: 'Before / after' }}
      />
      <Card className="max-w-3xl">
        <CaseDetailsForm conditions={conditions.map((c) => ({ slug: c.slug, title: c.title }))} />
      </Card>
    </>
  )
}
