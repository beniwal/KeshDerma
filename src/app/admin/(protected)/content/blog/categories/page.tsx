import type { Metadata } from 'next'
import { Trash2 } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { Card, Chip, PageHeader } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { deleteCategory } from '../actions'
import { loadCategories } from '../data'
import { CategoryForm } from './CategoryForm'

export const metadata: Metadata = { title: 'Blog categories' }
export const instant = false

export default async function BlogCategoriesPage({ searchParams }: PageProps<'/admin/content/blog/categories'>) {
  await requireRole('content')
  const [categories, sp, { data: links }] = await Promise.all([loadCategories(), searchParams, serviceDb().from('blog_post_categories').select('category_id')])
  const counts = new Map<string, number>()
  for (const l of links ?? []) counts.set(l.category_id, (counts.get(l.category_id) ?? 0) + 1)
  const nextSort = categories.reduce((m, c) => Math.max(m, c.sort), 0) + 1

  return (
    <>
      <PageHeader title="Blog categories" description="Categories appear as filter chips on the blog, each with its own page." back={{ href: '/admin/content/blog', label: 'All posts' }} />
      {sp.deleted && (
        <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          Category deleted.
        </p>
      )}
      <div className="space-y-6">
        <Card title="Add a category">
          <CategoryForm nextSort={nextSort} />
        </Card>
        {categories.map((c) => {
          const n = counts.get(c.id) ?? 0
          return (
            <Card
              key={c.id}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {c.name.en}
                  {c.name.hi && <span className="font-normal text-muted" lang="hi">· {c.name.hi}</span>}
                  <Chip tone={c.brand === 'kesh' ? 'green' : c.brand === 'derma' ? 'gold' : 'neutral'}>{n} {n === 1 ? 'post' : 'posts'}</Chip>
                </span>
              }
              actions={
                <form action={deleteCategory}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton
                    variant="light"
                    className="h-8 px-3 text-xs text-danger"
                    pendingLabel="Deleting…"
                    confirm={n ? `Delete “${c.name.en}”? ${n} post(s) will lose this category (the posts are kept).` : `Delete “${c.name.en}”?`}
                  >
                    <Trash2 className="size-3.5" /> Delete
                  </SubmitButton>
                </form>
              }
            >
              <CategoryForm category={c} />
            </Card>
          )
        })}
      </div>
    </>
  )
}
