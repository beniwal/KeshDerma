import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLink, Plus, Stethoscope } from 'lucide-react'
import { and, asc, count, eq, or, type SQL } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, content_pages } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { href } from '@/i18n/config'
import { contentPath, type PageType } from '@/lib/data/content'
import { formatDate } from '@/lib/format'
import { Chip, EmptyState, PageHeader, Select, StatusChip, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { PAGE_LOCALES, PAGE_STATUSES, PAGE_TYPES } from '@/components/content/schema'
import { pageTypeOrder } from './data'

export const metadata: Metadata = { title: 'Pages' }
export const instant = false

const TYPE_LABEL: Record<PageType, string> = { condition: 'Condition', treatment: 'Treatment', service: 'Service' }

function pick<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined
}

export default async function ContentPagesAdmin({ searchParams }: PageProps<'/admin/content/pages'>) {
  await requireRole('content')
  const sp = await searchParams
  const type = pick(sp.type, PAGE_TYPES)
  const locale = pick(sp.locale, PAGE_LOCALES)
  const status = pick(sp.status, PAGE_STATUSES)
  const review = sp.review === '1'
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : ''

  const filters: SQL[] = []
  if (type) filters.push(eq(content_pages.type, type))
  if (locale) filters.push(eq(content_pages.locale, locale))
  if (status) filters.push(eq(content_pages.status, status))
  if (review) filters.push(eq(content_pages.needs_review, true))
  if (q) filters.push(or(contains(content_pages.title, q), contains(content_pages.slug, q))!)
  const rows = await db
    .select({
      id: content_pages.id,
      type: content_pages.type,
      slug: content_pages.slug,
      locale: content_pages.locale,
      brand: content_pages.brand,
      title: content_pages.title,
      status: content_pages.status,
      needs_review: content_pages.needs_review,
      reviewed_at: content_pages.reviewed_at,
      updated_at: content_pages.updated_at,
    })
    .from(content_pages)
    .where(and(...filters))
    .orderBy(pageTypeOrder, asc(content_pages.sort), asc(content_pages.slug), asc(content_pages.locale))
  const all = await db.select({ type: content_pages.type, slug: content_pages.slug, locale: content_pages.locale }).from(content_pages)
  const [{ n: reviewCount }] = await db.select({ n: count() }).from(content_pages).where(eq(content_pages.needs_review, true))
  const versions = new Set(all.map((r) => `${r.type}:${r.slug}:${r.locale}`))
  const filtered = Boolean(type || locale || status || review || q)
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const base = { type, locale, status, review: review ? '1' : undefined, q: q || undefined, ...patch }
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v)
    const s = p.toString()
    return `/admin/content/pages${s ? `?${s}` : ''}`
  }

  return (
    <>
      <PageHeader
        title="Pages"
        description="Condition, treatment and service pages in English and Hindi. Every medical page needs a doctor’s review before launch."
        actions={
          <Link href="/admin/content/pages/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800">
            <Plus className="size-4" aria-hidden /> New page
          </Link>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Quick filters">
        <Link
          href={qs({ review: review ? undefined : '1' })}
          aria-pressed={review}
          className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${review ? 'border-gold-400 bg-gold-50 text-gold-800' : 'border-line-strong bg-white text-ink hover:border-green-700'}`}
        >
          <Stethoscope className="size-4" aria-hidden />
          Needs doctor review
          <span className="rounded-full bg-white px-1.5 text-xs tabular-nums">{reviewCount}</span>
        </Link>
        <Link
          href={qs({ status: status === 'draft' ? undefined : 'draft' })}
          aria-pressed={status === 'draft'}
          className={`inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold ${status === 'draft' ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:border-green-700'}`}
        >
          Drafts
        </Link>
      </div>

      <form className="mb-5 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_repeat(3,minmax(0,10rem))_auto_auto]" role="search">
        {review && <input type="hidden" name="review" value="1" />}
        <label className="sr-only" htmlFor="q">
          Search
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Search title or slug"
          className="h-10 rounded-xl border border-line-strong bg-white px-3.5 text-[0.95rem] focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none"
        />
        <Select name="type" defaultValue={type ?? ''} aria-label="Type" className="h-10 py-1.5">
          <option value="">All types</option>
          {PAGE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        <Select name="locale" defaultValue={locale ?? ''} aria-label="Language" className="h-10 py-1.5">
          <option value="">All languages</option>
          <option value="en">English</option>
          <option value="hi">Hindi</option>
        </Select>
        <Select name="status" defaultValue={status ?? ''} aria-label="Status" className="h-10 py-1.5">
          <option value="">Any status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </Select>
        <button className="h-10 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">Filter</button>
        {filtered && (
          <Link href="/admin/content/pages" className="inline-flex h-10 items-center justify-center px-2 text-sm text-muted hover:text-ink">
            Clear
          </Link>
        )}
      </form>

      {review && (
        <p role="status" className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
          Showing pages waiting for the doctor’s review. Open a page, check the medical content, then use “Mark reviewed by doctor”.
        </p>
      )}

      {!rows.length ? (
        <EmptyState
          title={filtered ? 'No pages match these filters' : 'No pages yet'}
          description={filtered ? 'Try clearing the filters.' : 'Create a condition or treatment page to get started.'}
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Page</TH>
              <TH>Language</TH>
              <TH>Status</TH>
              <TH>Medical review</TH>
              <TH>Updated</TH>
              <TH className="text-right">
                <span className="sr-only">Actions</span>
              </TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r) => {
              const missingHi = r.locale === 'en' && !versions.has(`${r.type}:${r.slug}:hi`)
              return (
                <TR key={r.id}>
                  <TD>
                    <Link href={`/admin/content/pages/${r.id}`} className="font-semibold text-green-900 hover:underline">
                      {r.title}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span>{TYPE_LABEL[r.type]}</span>
                      <span aria-hidden>·</span>
                      <code>/{r.slug}</code>
                      <span aria-hidden>·</span>
                      <span className={r.brand === 'derma' ? 'text-gold-700' : r.brand === 'kesh' ? 'text-green-700' : ''}>{r.brand === 'kesh' ? 'Kesh' : r.brand === 'derma' ? 'Derma' : 'Both'}</span>
                    </div>
                  </TD>
                  <TD>
                    <Chip tone="muted">{r.locale === 'hi' ? 'Hindi' : 'English'}</Chip>
                    {missingHi && <div className="mt-1 text-xs text-gold-700">No Hindi version</div>}
                  </TD>
                  <TD>
                    <StatusChip status={r.status} />
                  </TD>
                  <TD>
                    {r.needs_review ? (
                      <Chip tone="gold">Needs review</Chip>
                    ) : (
                      <span>
                        <Chip tone="green">Reviewed</Chip>
                        {r.reviewed_at && <span className="mt-1 block text-xs text-muted">{formatDate(r.reviewed_at)}</span>}
                      </span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap text-muted">{formatDate(r.updated_at)}</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-2">
                      <Link href={`/admin/content/pages/${r.id}`} className="inline-flex h-8 items-center rounded-full border border-line-strong bg-white px-3 text-xs font-semibold hover:border-green-700">
                        Edit
                      </Link>
                      {r.status === 'published' && (
                        <a
                          href={href(r.locale === 'hi' ? 'hi' : 'en', contentPath(r.type, r.slug))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold text-green-800 hover:underline"
                        >
                          View <ExternalLink className="size-3" aria-hidden />
                        </a>
                      )}
                    </div>
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
      <p className="mt-3 text-xs text-muted">
        {rows.length} page version{rows.length === 1 ? '' : 's'}
        {filtered ? ' match the filters' : ''}.
      </p>
    </>
  )
}
