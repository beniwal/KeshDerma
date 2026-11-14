import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink, Languages } from 'lucide-react'
import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { db, content_pages, doctors } from '@/lib/db'
import { getClinicFresh } from '@/lib/settings'
import { href } from '@/i18n/config'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { contentPath } from '@/lib/data/content'
import { Card, Chip, DetailList, PageHeader, StatusChip } from '@/components/admin/ui'
import { PageEditor } from '../PageEditor'
import { DeleteAction, PublishAction, ReviewAction, TranslateAction } from '../PageActions'
import { relatedOptions, toEditorPage } from '../data'

export const metadata: Metadata = { title: 'Edit page' }
export const instant = false

const NOTICES: Record<string, string> = {
  created: 'Draft created. Publish it when it is ready.',
  translation: 'Hindi draft created from the English page. Translate every field, then publish.',
}

export default async function EditContentPage({ params, searchParams }: PageProps<'/admin/content/pages/[id]'>) {
  const user = await requireRole('content')
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(id).success) notFound()
  const page = db.select().from(content_pages).where(eq(content_pages.id, id)).get()
  if (!page) notFound()

  const siblings = db
    .select({ id: content_pages.id, locale: content_pages.locale, status: content_pages.status, title: content_pages.title })
    .from(content_pages)
    .where(and(eq(content_pages.translation_group, page.translation_group), eq(content_pages.type, page.type), ne(content_pages.id, page.id)))
    .all()
  const reviewer = page.reviewed_by ? db.select({ name: doctors.name }).from(doctors).where(eq(doctors.id, page.reviewed_by)).get() : undefined
  const [options, clinic] = await Promise.all([relatedOptions(), getClinicFresh()])
  const other = siblings.find((s) => s.locale !== page.locale)
  const locale = page.locale === 'hi' ? 'hi' : 'en'
  const publicUrl = href(locale, contentPath(page.type, page.slug))
  const published = page.status === 'published'
  const notice = typeof sp.saved === 'string' ? NOTICES[sp.saved] : undefined
  const canReview = user.role === 'doctor' || user.role === 'owner'

  return (
    <>
      <PageHeader
        back={{ href: '/admin/content/pages', label: 'Pages' }}
        title={page.title}
        description={`${page.type[0].toUpperCase()}${page.type.slice(1)} · ${locale === 'hi' ? 'Hindi' : 'English'} · /${locale}${contentPath(page.type, page.slug)}`}
        actions={
          published ? (
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700"
            >
              View on site <ExternalLink className="size-4" aria-hidden />
            </a>
          ) : (
            <span className="inline-flex h-10 items-center rounded-full border border-dashed border-line-strong px-4 text-sm text-muted">Publish to view on site</span>
          )
        }
      />

      {notice && (
        <p role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          {notice}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 min-w-0 lg:order-1">
          <PageEditor initial={toEditorPage(page)} options={options} city={clinic.address.city} />
        </div>

        <aside className="order-1 space-y-4 lg:sticky lg:top-6 lg:order-2">
          <Card title="Status">
            <div className="mb-4 flex items-center gap-2">
              <StatusChip status={page.status} />
              <span className="text-xs text-muted">Updated {formatDate(page.updated_at, 'dateTime')}</span>
            </div>
            <PublishAction id={page.id} published={published} />
          </Card>

          <Card title="Medical review">
            <div className="mb-4">
              {page.needs_review ? (
                <Chip tone="gold">Needs the doctor’s review</Chip>
              ) : (
                <DetailList
                  items={[
                    ['Reviewed by', reviewer ? tx(reviewer.name, 'en') : '—'],
                    ['On', page.reviewed_at ? formatDate(page.reviewed_at, 'dateLong') : '—'],
                  ]}
                />
              )}
            </div>
            <ReviewAction id={page.id} needsReview={page.needs_review} allowed={canReview} />
          </Card>

          <Card title="Translation">
            {other ? (
              <Link href={`/admin/content/pages/${other.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 text-sm hover:border-green-700">
                <span className="flex items-center gap-2 font-semibold text-green-900">
                  <Languages className="size-4" aria-hidden />
                  Edit the {other.locale === 'hi' ? 'Hindi' : 'English'} version
                </span>
                <StatusChip status={other.status} />
              </Link>
            ) : page.locale === 'en' ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">No Hindi version yet. Hindi visitors see this English page with a notice, and search engines are pointed to the English URL.</p>
                <TranslateAction id={page.id} />
              </div>
            ) : (
              <p className="text-sm text-muted">There is no English version of this page.</p>
            )}
          </Card>

          <Card title="Delete">
            <p className="mb-3 text-sm text-muted">Removes only this {locale === 'hi' ? 'Hindi' : 'English'} version{other ? '; the other language stays' : ''}.</p>
            <DeleteAction id={page.id} label={`${page.title} (${locale})`} />
          </Card>
        </aside>
      </div>
    </>
  )
}
