import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLink, Plus, Tags } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { formatDate } from '@/lib/format'
import { Chip, EmptyState, PageHeader, Pagination, Select, StatusChip, Table, Tabs, TD, TH, THead, TR } from '@/components/admin/ui'
import { loadCategories, POST_STATUSES, type PostStatus } from './data'

export const metadata: Metadata = { title: 'Blog' }
export const instant = false

const PAGE_SIZE = 25

type Row = {
  id: string
  slug: string
  locale: string
  title: string
  status: PostStatus
  published_at: string | null
  updated_at: string
  translation_group: string
  blog_post_categories: { blog_categories: { slug: string; name: { en: string } } | null }[]
}

export default async function BlogAdminPage({ searchParams }: PageProps<'/admin/content/blog'>) {
  await requireRole('content')
  const sp = await searchParams
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '')
  const status = (POST_STATUSES as string[]).includes(one(sp.status)) ? (one(sp.status) as PostStatus) : 'all'
  const locale = one(sp.locale) === 'en' || one(sp.locale) === 'hi' ? one(sp.locale) : ''
  const category = one(sp.category)
  const q = one(sp.q).slice(0, 80)
  const page = Math.max(1, Number(one(sp.page)) || 1)
  const db = serviceDb()
  const categories = await loadCategories()
  const cat = categories.find((c) => c.slug === category)

  let postIds: string[] | null = null
  if (cat) {
    const { data } = await db.from('blog_post_categories').select('post_id').eq('category_id', cat.id)
    postIds = (data ?? []).map((r) => r.post_id)
  }

  let query = db
    .from('blog_posts')
    .select('id, slug, locale, title, status, published_at, updated_at, translation_group, blog_post_categories(blog_categories(slug, name))', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (status !== 'all') query = query.eq('status', status)
  if (locale) query = query.eq('locale', locale)
  if (postIds) query = query.in('id', postIds.length ? postIds : ['00000000-0000-0000-0000-000000000000'])
  if (q) {
    const safe = q.replace(/[%_,()\\*:."']/g, ' ').trim()
    if (safe) query = query.or(`title.ilike.*${safe}*,slug.ilike.*${safe}*`)
  }
  const { data, count } = await query
  const rows = (data ?? []) as unknown as Row[]

  const counts = await Promise.all(POST_STATUSES.map((s) => db.from('blog_posts').select('id', { count: 'exact', head: true }).eq('status', s)))
  const { data: groups } = await db.from('blog_posts').select('translation_group, locale').in('translation_group', rows.map((r) => r.translation_group).length ? rows.map((r) => r.translation_group) : ['00000000-0000-0000-0000-000000000000'])
  const localesByGroup = new Map<string, Set<string>>()
  for (const g of groups ?? []) localesByGroup.set(g.translation_group, (localesByGroup.get(g.translation_group) ?? new Set()).add(g.locale))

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
          ...POST_STATUSES.map((s, i) => ({ key: s, label: s[0].toUpperCase() + s.slice(1), href: qs({ status: s, page: 1 }), count: counts[i].count ?? 0 })),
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
                      .map((pc) => pc.blog_categories?.name.en)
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
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => qs({ page: p })} />
    </>
  )
}
