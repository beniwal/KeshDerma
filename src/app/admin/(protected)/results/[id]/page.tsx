import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink, ShieldOff } from 'lucide-react'
import { eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, results_cases } from '@/lib/db'
import { signedPrivateUrl } from '@/lib/storage'
import { listContent } from '@/lib/data/content'
import { formatDate, formatISODate } from '@/lib/format'
import { isI18nText } from '@/lib/i18n-text'
import { istToday } from '@/lib/time'
import { Card, Chip, PageHeader } from '@/components/admin/ui'
import { CaseDetailsForm, ConsentForm, DeleteCaseDialog, PublishSwitch, UploadSlot, WithdrawConsentButton } from '../forms'
import { GAP_LABELS, publishGaps } from '../consent'

export const metadata: Metadata = { title: 'Before / after case' }
export const instant = false

export default async function ResultsCasePage({ params }: PageProps<'/admin/results/[id]'>) {
  await requireRole('results')
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  const c = db
    .select({
      id: results_cases.id,
      brand: results_cases.brand,
      condition_slug: results_cases.condition_slug,
      title: results_cases.title,
      summary: results_cases.summary,
      duration_weeks: results_cases.duration_weeks,
      sort: results_cases.sort,
      before_private_path: results_cases.before_private_path,
      after_private_path: results_cases.after_private_path,
      before_public_url: results_cases.before_public_url,
      after_public_url: results_cases.after_public_url,
      consent_on_file: results_cases.consent_on_file,
      consent_date: results_cases.consent_date,
      consent_scope: results_cases.consent_scope,
      consent_doc_path: results_cases.consent_doc_path,
      consent_withdrawn_at: results_cases.consent_withdrawn_at,
      published: results_cases.published,
      published_at: results_cases.published_at,
      created_at: results_cases.created_at,
    })
    .from(results_cases)
    .where(eq(results_cases.id, id))
    .get()
  if (!c) notFound()
  const conditions = await listContent('condition', 'en').catch(() => [])

  const [beforeUrl, afterUrl, consentUrl] = await Promise.all([
    c.before_private_path ? signedPrivateUrl(c.before_private_path, 600) : null,
    c.after_private_path ? signedPrivateUrl(c.after_private_path, 600) : null,
    c.consent_doc_path ? signedPrivateUrl(c.consent_doc_path, 300) : null,
  ])

  const title = isI18nText(c.title) ? c.title : { en: '' }
  const summary = isI18nText(c.summary) ? c.summary : { en: '' }
  const gaps = publishGaps(c)
  const withdrawn = Boolean(c.consent_withdrawn_at)
  const photoLock = withdrawn ? 'Locked: consent was withdrawn.' : c.published ? 'Unpublish the case to replace its photos.' : null

  return (
    <>
      <PageHeader
        title={title.en || 'Untitled case'}
        description={`Created ${formatDate(c.created_at, 'dateTime')}`}
        back={{ href: '/admin/results', label: 'Before / after' }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {withdrawn ? <Chip tone="danger">Consent withdrawn</Chip> : c.published ? <Chip tone="green">Published</Chip> : <Chip tone="muted">Private</Chip>}
            {c.published && (
              <Link href="/en/results" target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-green-800 hover:underline">
                View on site <ExternalLink aria-hidden className="size-3.5" />
              </Link>
            )}
          </div>
        }
      />

      {withdrawn && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-danger/25 bg-danger-50 p-4 text-sm text-danger">
          <ShieldOff aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p>
            The patient withdrew consent on {formatDate(c.consent_withdrawn_at!, 'dateTime')}. The case was unpublished and its public photos deleted.
            It can no longer be published; create a new case if the patient signs a new consent form.
          </p>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-5">
          <Card title="Photos (private until published)">
            <div className="grid gap-5 sm:grid-cols-2">
              <UploadSlot caseId={c.id} kind="before" label="Before" hasFile={Boolean(c.before_private_path)} previewUrl={beforeUrl} lockedReason={photoLock} hint="JPG, PNG or WebP up to 10 MB. Location data is removed." />
              <UploadSlot caseId={c.id} kind="after" label="After" hasFile={Boolean(c.after_private_path)} previewUrl={afterUrl} lockedReason={photoLock} hint="Use the same framing and lighting as the before photo." />
            </div>
          </Card>

          <Card title="Details">
            <CaseDetailsForm
              conditions={conditions.map((x) => ({ slug: x.slug, title: x.title }))}
              initial={{
                id: c.id,
                brand: c.brand,
                condition_slug: c.condition_slug,
                title_en: title.en,
                title_hi: title.hi ?? '',
                summary_en: summary.en ?? '',
                summary_hi: summary.hi ?? '',
                duration_weeks: c.duration_weeks,
                sort: c.sort,
              }}
            />
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Publish">
            <PublishSwitch caseId={c.id} published={c.published} missing={gaps.map((g) => GAP_LABELS[g])} />
            {c.published && c.published_at && <p className="mt-3 text-xs text-muted">Published {formatDate(c.published_at, 'dateTime')}.</p>}
          </Card>

          <Card title="Written consent">
            <div className="space-y-5">
              <ConsentForm
                caseId={c.id}
                locked={withdrawn}
                today={istToday()}
                initial={{ consent_on_file: c.consent_on_file, consent_date: c.consent_date, consent_scope: c.consent_scope }}
              />
              <div className="border-t border-line pt-5">
                <UploadSlot
                  caseId={c.id}
                  kind="consent"
                  label="Signed consent form"
                  hasFile={Boolean(c.consent_doc_path)}
                  documentUrl={consentUrl}
                  lockedReason={withdrawn ? 'Locked: consent was withdrawn.' : null}
                  hint="PDF or photo of the signed form. Stored privately; links expire after five minutes."
                />
              </div>
              {c.consent_date && (
                <p className="text-xs text-muted">
                  Signed {formatISODate(c.consent_date, 'dateLong')} · scope: {c.consent_scope.length ? c.consent_scope.join(', ') : 'none'}
                </p>
              )}
            </div>
          </Card>

          <Card title="Patient withdrew consent?">
            {withdrawn ? (
              <p className="text-sm text-muted">Withdrawal recorded {formatDate(c.consent_withdrawn_at!, 'dateTime')}.</p>
            ) : (
              <>
                <p className="mb-4 text-sm text-muted">
                  Recording a withdrawal unpublishes the case at once, deletes its public photos and locks it. The private photos and the
                  consent form stay in the clinic’s records.
                </p>
                <WithdrawConsentButton caseId={c.id} published={c.published} />
              </>
            )}
          </Card>

          <DeleteCaseDialog caseId={c.id} />
        </div>
      </div>
    </>
  )
}
