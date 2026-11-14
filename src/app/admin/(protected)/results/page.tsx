import type { Metadata } from 'next'
import Link from 'next/link'
import { ImageOff, Plus } from 'lucide-react'
import { asc, desc } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, results_cases } from '@/lib/db'
import { signedPrivateUrl } from '@/lib/storage'
import { listContent } from '@/lib/data/content'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { Chip, EmptyState, PageHeader, Table, TD, TH, THead, TR } from '@/components/admin/ui'
import { publishGaps } from './consent'

export const metadata: Metadata = { title: 'Before / after' }
export const instant = false

const BRAND = { kesh: 'Kesh · hair', derma: 'Derma · skin', both: 'Hair & skin' } as const

export default async function ResultsAdminPage() {
  await requireRole('results')
  const rows = db
    .select({
      id: results_cases.id,
      brand: results_cases.brand,
      condition_slug: results_cases.condition_slug,
      title: results_cases.title,
      duration_weeks: results_cases.duration_weeks,
      before_private_path: results_cases.before_private_path,
      after_private_path: results_cases.after_private_path,
      consent_on_file: results_cases.consent_on_file,
      consent_date: results_cases.consent_date,
      consent_scope: results_cases.consent_scope,
      consent_doc_path: results_cases.consent_doc_path,
      consent_withdrawn_at: results_cases.consent_withdrawn_at,
      published: results_cases.published,
      published_at: results_cases.published_at,
      updated_at: results_cases.updated_at,
      sort: results_cases.sort,
    })
    .from(results_cases)
    .orderBy(desc(results_cases.published), asc(results_cases.sort), desc(results_cases.updated_at))
    .all()
  const conditions = await listContent('condition', 'en').catch(() => [])
  const conditionTitle = new Map(conditions.map((c) => [c.slug, c.title]))
  const thumbs = await Promise.all(rows.map((r) => (r.after_private_path ? signedPrivateUrl(r.after_private_path, 600) : null)))

  return (
    <>
      <PageHeader
        title="Before / after"
        description="Cases stay private until the patient's written consent is recorded. Only consented cases can be published, and the database enforces it."
        actions={
          <Link href="/admin/results/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800">
            <Plus aria-hidden className="size-4" /> New case
          </Link>
        }
      />
      {!rows.length ? (
        <EmptyState
          title="No cases yet"
          description="Create a case, upload the before and after photos and the signed consent form. It is published only when you switch it on."
          action={
            <Link href="/admin/results/new" className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white">
              <Plus aria-hidden className="size-4" /> New case
            </Link>
          }
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH className="w-20">Photo</TH>
              <TH>Case</TH>
              <TH>Consent</TH>
              <TH>Status</TH>
              <TH>Updated</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((r, i) => {
              const gaps = publishGaps(r)
              return (
                <TR key={r.id}>
                  <TD>
                    <div className="size-14 overflow-hidden rounded-lg border border-line bg-cream">
                      {thumbs[i] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbs[i]!} alt="" className="size-full object-cover" />
                      ) : (
                        <div className="flex size-full items-center justify-center text-subtle">
                          <ImageOff aria-hidden className="size-5" />
                        </div>
                      )}
                    </div>
                  </TD>
                  <TD>
                    <Link href={`/admin/results/${r.id}`} className="font-semibold text-green-900 hover:underline">
                      {tx(r.title, 'en') || 'Untitled case'}
                    </Link>
                    <div className="text-xs text-muted">
                      {BRAND[r.brand]}
                      {r.condition_slug ? ` · ${conditionTitle.get(r.condition_slug) ?? r.condition_slug}` : ''}
                      {r.duration_weeks ? ` · ${r.duration_weeks} weeks` : ''}
                    </div>
                  </TD>
                  <TD>
                    {r.consent_withdrawn_at ? (
                      <Chip tone="danger">Withdrawn {formatDate(r.consent_withdrawn_at)}</Chip>
                    ) : gaps.length === 0 ? (
                      <Chip tone="green">Complete</Chip>
                    ) : (
                      <Chip tone="gold">{gaps.length} missing</Chip>
                    )}
                  </TD>
                  <TD>{r.published ? <Chip tone="green">Published</Chip> : <Chip tone="muted">Private</Chip>}</TD>
                  <TD className="whitespace-nowrap text-muted">{formatDate(r.updated_at, 'date')}</TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      )}
    </>
  )
}
