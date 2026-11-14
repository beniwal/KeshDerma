import type { Metadata } from 'next'
import { Trash2 } from 'lucide-react'
import { count } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, blog_post_categories } from '@/lib/db'
import { Card, Chip, PageHeader } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { deleteCategory } from '../actions'
import { loadCategories } from '../data'
import { CategoryForm } from './CategoryForm'

export const metadata: Metadata = { title: 'Blog categories' }
export const instant = false

export default async function BlogCategoriesPage({ searchParams }: PageProps<'/admin/content/blog/categories'>) {
  await requireRole('content')
  const [categories, sp] = await Promise.all([loadCategories(), searchParams])
  const links = db.select({ category_id: blog_post_categories.category_id, n: count() }).from(blog_post_categories).groupBy(blog_post_categories.category_id).all()
  const counts = new Map(links.map((l) => [l.category_id, l.n]))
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
