import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { SITE_URL } from '@/config/site'
import { getClinicFresh } from '@/lib/settings'
import { PageHeader } from '@/components/admin/ui'
import { PostEditorForm } from '../PostEditorForm'
import { emptyPost, loadCategories, loadDoctors, loadTopics } from '../data'

export const metadata: Metadata = { title: 'New blog post' }
export const instant = false

export default async function NewBlogPostPage() {
  await requireRole('content')
  const [categories, doctors, topics, clinic] = await Promise.all([loadCategories(), loadDoctors(), loadTopics(), getClinicFresh()])
  return (
    <>
      <PageHeader title="New blog post" description="Write in English first; you can create the Hindi version after saving." back={{ href: '/admin/content/blog', label: 'All posts' }} />
      <PostEditorForm post={emptyPost(doctors[0]?.id ?? null)} categories={categories} doctors={doctors} topics={topics} siteUrl={SITE_URL} city={clinic.address.city} />
    </>
  )
}
