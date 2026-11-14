import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLink, PlayCircle, ShieldAlert, ShieldCheck } from 'lucide-react'
import { count, desc, eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, testimonials } from '@/lib/db'
import { listContent } from '@/lib/data/content'
import { getReviewsSyncStatus } from '@/lib/reviews/google'
import { formatDate } from '@/lib/format'
import { youTubeWatchUrl } from '@/lib/reviews/youtube'
import { Card, Chip, DetailList, EmptyState, PageHeader, Pagination, StatusChip, Tabs } from '@/components/admin/ui'
import { StarRating } from '@/components/ui/primitives'
import { AddTestimonialDialog, EditTestimonialDialog, ModerationButtons, RefreshReviewsButton } from './forms'

export const metadata: Metadata = { title: 'Feedback' }
export const instant = false

const STATUSES = ['pending', 'approved', 'rejected'] as const
type Status = (typeof STATUSES)[number]
type TabKey = Status | 'google'
const PAGE_SIZE = 20

const BRAND_LABEL = { kesh: 'Kesh · hair', derma: 'Derma · skin', both: 'Hair & skin' } as const

export default async function FeedbackAdminPage({ searchParams }: PageProps<'/admin/feedback'>) {
  await requireRole('feedback')
  const sp = await searchParams
  const tab: TabKey = sp.tab === 'google' || (STATUSES as readonly string[]).includes(String(sp.tab)) ? (sp.tab as TabKey) : 'pending'
  const page = Math.max(1, Number(sp.page) || 1)

  const counts = STATUSES.map((s) => db.select({ n: count() }).from(testimonials).where(eq(testimonials.status, s)).get()!.n)
  const conditions = await listContent('condition', 'en').catch(() => [])
  const conditionOptions = conditions.map((c) => ({ slug: c.slug, title: c.title }))
  const conditionTitle = new Map(conditionOptions.map((c) => [c.slug, c.title]))

  const tabs = (
    <Tabs
      active={tab}
      items={[
        ...STATUSES.map((s, i) => ({ key: s, label: s[0].toUpperCase() + s.slice(1), href: `/admin/feedback?tab=${s}`, count: counts[i] })),
        { key: 'google', label: 'Google', href: '/admin/feedback?tab=google' },
      ]}
    />
  )

  return (
    <>
      <PageHeader
        title="Feedback"
        description="Patient feedback from the website and testimonials added by staff. Only items with the patient's publish consent can be approved."
        actions={<AddTestimonialDialog conditions={conditionOptions} />}
      />
      {tabs}
      {tab === 'google' ? (
        <GoogleTab />
      ) : (
        <Queue status={tab} page={page} total={counts[STATUSES.indexOf(tab)]} conditionTitle={conditionTitle} conditions={conditionOptions} />
      )}
    </>
  )
}

async function Queue({
  status,
  page,
  total,
  conditionTitle,
  conditions,
}: {
  status: Status
  page: number
  total: number
  conditionTitle: Map<string, string>
  conditions: { slug: string; title: string }[]
}) {
  const rows = await db.query.testimonials.findMany({
    columns: {
      id: true,
      patient_name: true,
      display_name: true,
      city: true,
      rating: true,
      body: true,
      locale: true,
      youtube_id: true,
      condition_slug: true,
      brand: true,
      source: true,
      publish_consent: true,
      status: true,
      featured: true,
      is_sample: true,
      created_at: true,
      approved_at: true,
    },
    with: { appointment: { columns: { id: true, ref: true } } },
    where: eq(testimonials.status, status),
    orderBy: [desc(status === 'approved' ? testimonials.featured : testimonials.created_at), desc(testimonials.created_at)],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  })

  if (!rows.length) {
    const empty = {
      pending: ['Nothing waiting for review', 'New feedback from the website’s post-visit form appears here.'],
      approved: ['No published testimonials yet', 'Approve feedback from Pending, or add a testimonial you received another way.'],
      rejected: ['Nothing rejected', 'Rejected items stay here, unpublished, until you delete them.'],
    }[status]
    return <EmptyState title={empty[0]} description={empty[1]} />
  }

  return (
    <>
      <ul className="space-y-4">
        {rows.map((r) => {
          const appointment = r.appointment
          const brand = r.brand
          return (
            <li key={r.id}>
              <Card padded={false}>
                <div className="p-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    {r.rating ? <StarRating value={r.rating} size={15} label={`${r.rating} out of 5`} className="mr-1 [&_svg]:shrink-0" /> : null}
                    <StatusChip status={r.status} />
                    {r.featured && <Chip tone="gold">Featured on home</Chip>}
                    {r.publish_consent ? (
                      <Chip tone="green">
                        <ShieldCheck aria-hidden className="size-3" /> Publish consent
                      </Chip>
                    ) : (
                      <Chip tone="danger">
                        <ShieldAlert aria-hidden className="size-3" /> Private: no consent
                      </Chip>
                    )}
                    {r.is_sample && <Chip tone="muted">Sample content</Chip>}
                    {r.rating != null && r.rating <= 2 && r.status === 'pending' && <Chip tone="danger">Follow up</Chip>}
                  </div>

                  {r.body ? (
                    <p lang={r.locale} className="max-w-3xl text-[0.95rem] leading-relaxed whitespace-pre-line text-ink">
                      {r.body}
                    </p>
                  ) : (
                    <p className="text-sm text-muted italic">No comment.</p>
                  )}
                  {r.youtube_id && (
                    <a
                      href={youTubeWatchUrl(r.youtube_id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-green-800 hover:underline"
                    >
                      <PlayCircle aria-hidden className="size-4" /> Video {r.youtube_id} <ExternalLink aria-hidden className="size-3" />
                    </a>
                  )}

                  <p className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="font-semibold text-ink">{[r.display_name, r.city].filter(Boolean).join(', ')}</span>
                    <span aria-hidden>·</span>
                    <span>Patient: {r.patient_name}</span>
                    <span aria-hidden>·</span>
                    <span>{r.source === 'feedback_form' ? 'Website form' : 'Added by staff'}</span>
                    <span aria-hidden>·</span>
                    <span>
                      {r.locale === 'hi' ? 'Hindi' : 'English'} · {BRAND_LABEL[brand]}
                      {r.condition_slug ? ` · ${conditionTitle.get(r.condition_slug) ?? r.condition_slug}` : ''}
                    </span>
                    <span aria-hidden>·</span>
                    {appointment ? (
                      <Link href={`/admin/appointments/${appointment.id}`} className="text-green-800 hover:underline">
                        Visit {appointment.ref}
                      </Link>
                    ) : (
                      <span>No visit linked</span>
                    )}
                    <span aria-hidden>·</span>
                    <span>Received {formatDate(r.created_at, 'dateTime')}</span>
                  </p>
                </div>

                <div className="flex flex-col gap-3 border-t border-line bg-cream/40 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <ModerationButtons id={r.id} status={r.status as Status} featured={r.featured} consent={r.publish_consent} />
                  <div className="flex flex-wrap items-center gap-3">
                    {!r.publish_consent && r.status !== 'rejected' && (
                      <p className="text-xs text-muted">The patient kept this private: it can be read but not published.</p>
                    )}
                    <EditTestimonialDialog
                      conditions={conditions}
                      initial={{
                        id: r.id,
                        patient_name: r.patient_name,
                        display_name: r.display_name,
                        city: r.city,
                        rating: r.rating,
                        body: r.body,
                        locale: r.locale,
                        youtube_id: r.youtube_id,
                        condition_slug: r.condition_slug,
                        brand: r.brand,
                        source: r.source,
                        publish_consent: r.publish_consent,
                      }}
                    />
                  </div>
                </div>
              </Card>
            </li>
          )
        })}
      </ul>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} hrefFor={(p) => `/admin/feedback?tab=${status}&page=${p}`} />
    </>
  )
}

async function GoogleTab() {
  const s = await getReviewsSyncStatus()
  const ready = s.keyConfigured && Boolean(s.placeId)
  const lastError = s.lastAttempt?.error ?? null
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <Card title="Google reviews sync">
          <DetailList
            items={[
              ['API key', s.keyConfigured ? <Chip tone="green">Configured</Chip> : <Chip tone="danger">Missing: GOOGLE_PLACES_API_KEY</Chip>],
              [
                'Place ID',
                s.placeId ? (
                  <code className="text-xs">{s.placeId}</code>
                ) : (
                  <span>
                    <Chip tone="danger">Not set</Chip>{' '}
                    <Link href="/admin/settings" className="text-sm text-green-800 hover:underline">
                      Settings → Clinic
                    </Link>
                  </span>
                ),
              ],
              ['Last attempt', s.lastAttempt ? formatDate(s.lastAttempt.at, 'dateTime') : 'Never'],
              ['Last successful sync', s.lastSuccess ? formatDate(s.lastSuccess.at, 'dateTime') : 'Never'],
              ['Rating on Google', s.lastSuccess?.rating != null ? `${s.lastSuccess.rating.toFixed(1)} ★` : '—'],
              ['Total reviews', s.lastSuccess?.total ?? '—'],
              ['Last error', lastError ? <span className="text-danger">{lastError}</span> : <span className="text-muted">None</span>],
            ]}
          />
          {s.lastSuccess?.placeUrl && (
            <a href={s.lastSuccess.placeUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-green-800 hover:underline">
              Open the clinic on Google Maps <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
        </Card>

        <Card title={`Reviews shown on the website${s.lastSuccess ? ` (${s.lastSuccess.reviews.length})` : ''}`}>
          {s.lastSuccess?.reviews.length ? (
            <ul className="divide-y divide-line">
              {s.lastSuccess.reviews.map((r, i) => (
                <li key={r.uri ?? i} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <StarRating value={r.rating} size={13} className="[&_svg]:shrink-0" />
                    <span className="font-semibold">{r.author}</span>
                    <span className="text-muted">{r.relativeTime}</span>
                  </div>
                  {r.text && <p className="mt-1 line-clamp-3 text-sm text-ink/85">{r.text}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              No Google reviews yet. Until a sync succeeds, the website shows approved testimonials only and hides the Google rating badge.
            </p>
          )}
        </Card>
      </div>

      <Card title="Refresh">
        <p className="mb-4 text-sm leading-relaxed text-muted">
          The rating and up to five recent reviews are fetched from the Google Places API every six hours and shown unedited, with a link to
          Google. Use this to fetch them now.
        </p>
        {!ready && (
          <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 p-3 text-sm text-gold-800">
            Needs <code className="text-xs">GOOGLE_PLACES_API_KEY</code> on the server and the clinic’s Place ID in{' '}
            <Link href="/admin/settings" className="font-semibold underline">
              Settings → Clinic
            </Link>
            . A refresh now will only record what is missing.
          </p>
        )}
        <RefreshReviewsButton />
      </Card>
    </div>
  )
}
