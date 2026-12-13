import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLink, Plus, Tags } from 'lucide-react'
import { and, count, desc, eq, inArray, or, type SQL } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, blog_post_categories, blog_posts } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { formatDate } from '@/lib/format'
import { Chip, EmptyState, PageHeader, Pagination, Select, StatusChip, Table, Tabs, TD, TH, THead, TR } from '@/components/admin/ui'
import { loadCategories, POST_STATUSES, type PostStatus } from './data'

export const metadata: Metadata = { title: 'Blog' }
export const instant = false

const PAGE_SIZE = 25

export default async function BlogAdminPage({ searchParams }: PageProps<'/admin/content/blog'>) {
  await requireRole('content')
  const sp = await searchParams
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '')
  const status = (POST_STATUSES as string[]).includes(one(sp.status)) ? (one(sp.status) as PostStatus) : 'all'
  const locale = one(sp.locale) === 'en' || one(sp.locale) === 'hi' ? one(sp.locale) : ''
  const category = one(sp.category)
  const q = one(sp.q).slice(0, 80)
  const page = Math.max(1, Number(one(sp.page)) || 1)
  const categories = await loadCategories()
  const cat = categories.find((c) => c.slug === category)

  const filters: SQL[] = []
  if (status !== 'all') filters.push(eq(blog_posts.status, status))
  if (locale) filters.push(eq(blog_posts.locale, locale as 'en' | 'hi'))
  if (cat) filters.push(inArray(blog_posts.id, db.select({ id: blog_post_categories.post_id }).from(blog_post_categories).where(eq(blog_post_categories.category_id, cat.id))))
  if (q) filters.push(or(contains(blog_posts.title, q), contains(blog_posts.slug, q))!)
  const where = and(...filters)

  const rows = await db.query.blog_posts.findMany({
    columns: { id: true, slug: true, locale: true, title: true, status: true, published_at: true, updated_at: true, translation_group: true },
    with: { blog_post_categories: { with: { category: { columns: { slug: true, name: true } } } } },
    where,
    orderBy: [desc(blog_posts.updated_at)],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  })
  const [{ n: total }] = await db.select({ n: count() }).from(blog_posts).where(where)

  const counts = await Promise.all(POST_STATUSES.map(async (s) => (await db.select({ n: count() }).from(blog_posts).where(eq(blog_posts.status, s)))[0].n))
  const groupIds = rows.map((r) => r.translation_group)
  const groups = groupIds.length
    ? await db.select({ translation_group: blog_posts.translation_group, locale: blog_posts.locale }).from(blog_posts).where(inArray(blog_posts.translation_group, groupIds))
    : []
  const localesByGroup = new Map<string, Set<string>>()
  for (const g of groups) localesByGroup.set(g.translation_group, (localesByGroup.get(g.translation_group) ?? new Set()).add(g.locale))

  const qs = (over: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams()
    const merged = { status: status === 'all' ? '' : status, locale, category, q, ...over }
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')) params.set(k, String(v))
    const s = params.toString()
    return `/admin/content/blog${s ? `?${s}` : ''}`
  }

  return (
    <>
      <PageHeader
        title="Blog"
        description="Doctor-written articles in English and Hindi. Published posts appear on the website, sitemap and condition pages."
        actions={
          <>
            <Link href="/admin/content/blog/categories" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
              <Tags className="size-4" /> Categories
            </Link>
            <Link href="/admin/content/blog/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">
              <Plus className="size-4" /> New post
            </Link>
          </>
        }
      />
      {one(sp.deleted) && (
        <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          Post deleted.
        </p>
      )}
      <Tabs
        active={status}
        items={[
          { key: 'all', label: 'All', href: qs({ status: '', page: 1 }) },
          ...POST_STATUSES.map((s, i) => ({ key: s, label: s[0].toUpperCase() + s.slice(1), href: qs({ status: s, page: 1 }), count: counts[i] })),
        ]}
      />
      <form className="mb-5 flex flex-wrap items-end gap-3" role="search">
        {status !== 'all' && <input type="hidden" name="status" value={status} />}
        <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs font-medium text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Title or slug" className="h-10 rounded-xl border border-line-strong bg-white px-3.5 text-sm text-ink focus:border-green-700 focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Language
          <Select name="locale" defaultValue={locale} className="h-10 w-36 text-sm">
            <option value="">All</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Category
          <Select name="category" defaultValue={category} className="h-10 w-48 text-sm">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name.en}
              </option>
            ))}
          </Select>
        </label>
        <button className="h-10 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">Filter</button>
        {(q || locale || category) && (
          <Link href={qs({ q: '', locale: '', category: '', page: 1 })} className="h-10 px-2 text-sm leading-10 text-muted hover:text-ink">
            Clear
          </Link>
        )}
      </form>

      {!rows.length ? (
        <EmptyState
          title="No posts here"
          description={q || locale || category || status !== 'all' ? 'Try clearing the filters.' : 'Write the first article: it will appear on the website once published.'}
          action={
            <Link href="/admin/content/blog/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white">
              <Plus className="size-4" /> New post
            </Link>
          }
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Title</TH>
              <TH>Language</TH>
              <TH>Status</TH>
              <TH>Categories</TH>
              <TH>Publish date</TH>
              <TH>Updated</TH>
              <TH className="text-right">
                <span className="sr-only">Actions</span>
              </TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const langs = localesByGroup.get(r.translation_group) ?? new Set([r.locale])
              const missingHindi = r.locale === 'en' && !langs.has('hi')
              return (
                <TR key={r.id}>
                  <TD>
                    <Link href={`/admin/content/blog/${r.id}`} className="font-semibold text-green-900 hover:underline" lang={r.locale}>
                      {r.title}
                    </Link>
                    <div className="text-xs text-muted">/{r.slug}</div>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      <Chip tone={r.locale === 'hi' ? 'gold' : 'neutral'}>{r.locale === 'hi' ? 'Hindi' : 'English'}</Chip>
                      {missingHindi && <Chip tone="muted">No Hindi</Chip>}
                    </div>
                  </TD>
                  <TD>
                    <StatusChip status={r.status} />
                  </TD>
                  <TD className="text-xs text-muted">
                    {r.blog_post_categories
                      .map((pc) => pc.category?.name.en)
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </TD>
                  <TD className="whitespace-nowrap text-muted">{r.published_at ? formatDate(r.published_at, r.status === 'scheduled' ? 'dateTime' : 'date') : '—'}</TD>
                  <TD className="whitespace-nowrap text-muted">{formatDate(r.updated_at, 'date')}</TD>
                  <TD className="text-right">
                    {r.status === 'published' && (
                      <a href={`/${r.locale}/blog/${r.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-green-800 hover:underline">
                        View <ExternalLink className="size-3" />
                      </a>
                    )}
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => qs({ page: p })} />
    </>
  )
}
