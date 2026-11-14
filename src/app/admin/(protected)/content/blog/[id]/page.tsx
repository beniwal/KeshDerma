import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Languages, Trash2 } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { SITE_URL } from '@/config/site'
import { getClinicFresh } from '@/lib/settings'
import { formatDate } from '@/lib/format'
import { Card, PageHeader, StatusChip } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { PostEditorForm } from '../PostEditorForm'
import { createHindiVersion, deletePost } from '../actions'
import { loadCategories, loadDoctors, loadPost, loadTopics } from '../data'

export const metadata: Metadata = { title: 'Edit blog post' }
export const instant = false

export default async function EditBlogPostPage({ params, searchParams }: PageProps<'/admin/content/blog/[id]'>) {
  await requireRole('content')
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(id).success) notFound()
  const [loaded, categories, doctors, topics, clinic] = await Promise.all([loadPost(id), loadCategories(), loadDoctors(), loadTopics(), getClinicFresh()])
  if (!loaded) notFound()
  const { post, siblings } = loaded
  const hindi = siblings.find((s) => s.locale === 'hi')
  const english = siblings.find((s) => s.locale === 'en')

  return (
    <>
      <PageHeader
        title={post.locale === 'hi' ? 'Edit Hindi post' : 'Edit post'}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusChip status={post.status} />
            {post.updatedAt && <span>Last saved {formatDate(post.updatedAt, 'dateTime')}</span>}
          </span>
        }
        back={{ href: '/admin/content/blog', label: 'All posts' }}
      />
      {sp.created && (
        <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          {post.locale === 'hi' && post.status === 'draft' ? 'Hindi draft created from the English post. Translate it, then publish.' : 'Post created.'}
        </p>
      )}
      <PostEditorForm post={post} categories={categories} doctors={doctors} topics={topics} siteUrl={SITE_URL} city={clinic.address.city} />

      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:mr-[23.5rem]">
        <Card title="Translations">
          {post.locale === 'en' ? (
            hindi ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                Hindi version: <StatusChip status={hindi.status} />
                <Link href={`/admin/content/blog/${hindi.id}`} className="font-semibold text-green-800 underline">
                  Edit Hindi version
                </Link>
              </p>
            ) : (
              <form action={createHindiVersion} className="space-y-3">
                <input type="hidden" name="id" value={post.id ?? ''} />
                <p className="text-sm text-muted">Copies this post into a Hindi draft with the same address, categories and FAQs, ready to translate. Until it is published, Hindi readers see this English post with a notice.</p>
                <SubmitButton variant="light" pendingLabel="Creating…">
                  <Languages className="size-4" /> Create Hindi version
                </SubmitButton>
              </form>
            )
          ) : english ? (
            <p className="text-sm">
              English version:{' '}
              <Link href={`/admin/content/blog/${english.id}`} className="font-semibold text-green-800 underline">
                Edit English version
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted">This post has no English version.</p>
          )}
        </Card>
        <Card title="Delete post">
          <form action={deletePost} className="space-y-3">
            <input type="hidden" name="id" value={post.id ?? ''} />
            <p className="text-sm text-muted">Removes this {post.locale === 'hi' ? 'Hindi' : 'English'} version from the website immediately. This cannot be undone.</p>
            <SubmitButton variant="danger" pendingLabel="Deleting…" confirm="Delete this post permanently? This cannot be undone.">
              <Trash2 className="size-4" /> Delete post
            </SubmitButton>
          </form>
        </Card>
      </div>
    </>
  )
}
