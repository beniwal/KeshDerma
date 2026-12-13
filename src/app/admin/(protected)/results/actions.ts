'use server'
import { randomUUID } from 'node:crypto'
import { revalidatePath, updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { db, results_cases } from '@/lib/db'
import { isCheckViolation } from '@/lib/db/errors'
import { iso } from '@/lib/db/time'
import type { I18n, NewRow } from '@/lib/db/types'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { publishPrivateImage, removePrivate, removePublicByUrl } from '@/lib/storage'
import { istToday } from '@/lib/time'
import { bool, failure, str, success, zodFailure, type ActionState } from '@/lib/admin/action-state'
import { GAP_LABELS, isValidConsentDate, normalizeScopes, publishGaps } from './consent'

type CaseUpdate = Partial<NewRow<'results_cases'>>

const CASE_COLUMNS = {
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
}

async function loadCase(id: string) {
  const [row] = await db.select(CASE_COLUMNS).from(results_cases).where(eq(results_cases.id, id))
  return row ?? null
}

function refresh(id?: string, publicChange = false) {
  if (publicChange) updateTag(TAGS.results)
  revalidatePath('/admin/results')
  if (id) revalidatePath(`/admin/results/${id}`)
}

// ----------------------------------------------------------------------------- details

const detailsSchema = z.object({
  brand: z.enum(['kesh', 'derma', 'both']),
  condition_slug: z
    .string()
    .trim()
    .regex(/^([a-z0-9-]{1,80})?$/, 'Choose a condition from the list.')
    .transform((v) => v || null),
  title_en: z.string().trim().min(3, 'Enter an English title.').max(140),
  title_hi: z.string().trim().max(140),
  summary_en: z.string().trim().max(1000),
  summary_hi: z.string().trim().max(1000),
  duration_weeks: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .pipe(z.number().int('Whole weeks only.').min(1, 'At least one week.').max(520).nullable()),
  sort: z
    .string()
    .trim()
    .transform((v) => (v === '' ? 0 : Number(v)))
    .pipe(z.number().int().min(-1000).max(1000)),
})

function readDetails(fd: FormData) {
  const parsed = detailsSchema.safeParse({
    brand: str(fd, 'brand'),
    condition_slug: str(fd, 'condition_slug'),
    title_en: str(fd, 'title_en'),
    title_hi: str(fd, 'title_hi'),
    summary_en: str(fd, 'summary_en'),
    summary_hi: str(fd, 'summary_hi'),
    duration_weeks: str(fd, 'duration_weeks'),
    sort: str(fd, 'sort'),
  })
  if (!parsed.success) return { error: zodFailure(parsed.error) } as const
  const d = parsed.data
  return {
    row: {
      brand: d.brand,
      condition_slug: d.condition_slug,
      title: d.title_hi ? { en: d.title_en, hi: d.title_hi } : { en: d.title_en },
      // An empty summary is stored as {} (the column default).
      summary: (d.summary_en || d.summary_hi ? { en: d.summary_en, ...(d.summary_hi ? { hi: d.summary_hi } : {}) } : {}) as I18n,
      duration_weeks: d.duration_weeks,
      sort: d.sort,
    },
  } as const
}

/** Create a draft case (unpublished, no consent yet) and open its editor. */
export async function createCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const r = readDetails(fd)
  if ('error' in r) return r.error!
  const data = { id: randomUUID() }
  await db.insert(results_cases).values({ ...r.row, id: data.id, created_by: user.id })
  await audit(user, 'results.create', 'results_case', data.id, { after: r.row })
  refresh()
  redirect(`/admin/results/${data.id}`)
}

export async function updateCaseDetails(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const before = await loadCase(id.data)
  if (!before) return failure('This case no longer exists.')
  const r = readDetails(fd)
  if ('error' in r) return r.error!
  await db.update(results_cases).set(r.row).where(eq(results_cases.id, id.data))
  await audit(user, 'results.edit', 'results_case', id.data, {
    before: { brand: before.brand, condition_slug: before.condition_slug, title: before.title, summary: before.summary, duration_weeks: before.duration_weeks, sort: before.sort },
    after: r.row,
  })
  refresh(id.data, before.published)
  return success(before.published ? 'Saved. The public page is updated.' : 'Saved.')
}

// ----------------------------------------------------------------------------- consent

/** Record what is on file: signed form ticked, signing date and scope. Every change is audited. */
export async function saveConsent(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const before = await loadCase(id.data)
  if (!before) return failure('This case no longer exists.')
  if (before.consent_withdrawn_at) return failure('Consent was withdrawn for this case. Create a new case if the patient signs a new consent form.')

  const onFile = bool(fd, 'consent_on_file')
  const date = str(fd, 'consent_date')
  const scope = normalizeScopes(fd.getAll('consent_scope').map(String))
  if (date && !isValidConsentDate(date, istToday())) return failure('Check the consent date.', { consent_date: 'Enter a real date that is not in the future.' })

  const after: CaseUpdate = { consent_on_file: onFile, consent_date: date || null, consent_scope: scope }
  const stillPublishable = publishGaps({ ...before, ...after, consent_scope: scope, consent_date: date || null }).length === 0
  if (before.published && !stillPublishable) {
    return failure('This case is published. To change consent so that it no longer covers the website, use “Withdraw consent” (or unpublish first).')
  }
  await db.update(results_cases).set(after).where(eq(results_cases.id, id.data))
  await audit(user, 'results.consent_update', 'results_case', id.data, {
    before: { consent_on_file: before.consent_on_file, consent_date: before.consent_date, consent_scope: before.consent_scope },
    after,
  })
  refresh(id.data)
  return success('Consent details saved.')
}

// ----------------------------------------------------------------------------- publish / unpublish

/** Copy both private photos to public storage and publish. Refused unless every consent requirement is met. */
export async function publishCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const c = await loadCase(id.data)
  if (!c) return failure('This case no longer exists.')
  if (c.published) return success('Already published.')
  const gaps = publishGaps(c)
  if (gaps.length) return failure(`Not published: ${gaps.map((g) => GAP_LABELS[g]).join(' ')}`)

  // One at a time, so a failure never leaves an untracked public copy behind.
  const urls: string[] = []
  try {
    urls.push((await publishPrivateImage(c.before_private_path!, 'results')).url)
    urls.push((await publishPrivateImage(c.after_private_path!, 'results')).url)
  } catch (err) {
    await removePublicByUrl(urls)
    return failure(`Could not copy the photos: ${err instanceof Error ? err.message : String(err)}`)
  }
  const after: CaseUpdate = { published: true, published_at: iso(), before_public_url: urls[0], after_public_url: urls[1] }
  try {
    await db.update(results_cases).set(after).where(eq(results_cases.id, id.data))
  } catch (e) {
    await removePublicByUrl(urls)
    // The database refused (consent requirements not met).
    if (isCheckViolation(e, 'results_publish_requires_consent')) return failure('The database refused to publish: written consent requirements are not met.')
    throw e
  }
  await audit(user, 'results.publish', 'results_case', id.data, { before: { published: false }, after })
  refresh(id.data, true)
  return success('Published. The case is now on the Results page.')
}

/** The editor's "Show on the website" switch: `to` is "on" or "off". */
export async function setPublished(prev: ActionState, fd: FormData): Promise<ActionState> {
  return str(fd, 'to') === 'on' ? publishCase(prev, fd) : unpublishCase(prev, fd)
}

/** Delete the public copies first (so nothing stays reachable), then mark the case unpublished. */
async function takeDown(c: NonNullable<Awaited<ReturnType<typeof loadCase>>>, extra: CaseUpdate = {}) {
  await removePublicByUrl([c.before_public_url, c.after_public_url])
  const patch: CaseUpdate = { published: false, published_at: null, before_public_url: null, after_public_url: null, ...extra }
  await db.update(results_cases).set(patch).where(eq(results_cases.id, c.id))
  return patch
}

export async function unpublishCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const c = await loadCase(id.data)
  if (!c) return failure('This case no longer exists.')
  const patch = await takeDown(c)
  await audit(user, 'results.unpublish', 'results_case', c.id, {
    before: { published: c.published, before_public_url: c.before_public_url, after_public_url: c.after_public_url },
    after: patch,
  })
  refresh(c.id, true)
  return success('Unpublished. The public photos were deleted.')
}

/** The patient withdrew consent: take the case down, delete public copies and lock it. */
export async function withdrawConsent(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const c = await loadCase(id.data)
  if (!c) return failure('This case no longer exists.')
  if (c.consent_withdrawn_at) return success('Consent was already withdrawn.')
  const patch = await takeDown(c, { consent_withdrawn_at: iso() })
  await audit(user, 'results.consent_withdrawn', 'results_case', c.id, {
    before: { published: c.published, consent_withdrawn_at: null, before_public_url: c.before_public_url, after_public_url: c.after_public_url },
    after: patch,
  })
  refresh(c.id, true)
  return success('Consent withdrawal recorded. The case is unpublished and its public photos were deleted.')
}

/** Delete the case and every file that belongs to it (public copies, private photos, consent form). */
export async function deleteCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('results')
  const id = z.uuid().safeParse(str(fd, 'id'))
  if (!id.success) return failure('Unknown case.')
  const c = await loadCase(id.data)
  if (!c) return failure('This case no longer exists.')
  if (str(fd, 'confirm') !== 'DELETE') return failure('Type DELETE to confirm.', { confirm: 'Type DELETE to confirm.' })

  await removePublicByUrl([c.before_public_url, c.after_public_url])
  await db.delete(results_cases).where(eq(results_cases.id, c.id))
  // Missing files are ignored and failures logged, never thrown.
  await removePrivate([c.before_private_path, c.after_private_path, c.consent_doc_path])
  await audit(user, 'results.delete', 'results_case', c.id, { before: c })
  refresh(undefined, c.published)
  redirect('/admin/results')
}
