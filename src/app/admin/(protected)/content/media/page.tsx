import type { Metadata } from 'next'
import Image from 'next/image'
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { isI18nText } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { Card, Chip, EmptyState, PageHeader, Pagination, Tabs } from '@/components/admin/ui'
import { CopyButton, Dialog, SubmitButton } from '@/components/admin/client'
import { deleteMedia, toggleGallery } from './actions'
import { MediaEditForm, MediaUploader } from './MediaForms'

export const metadata: Metadata = { title: 'Media & gallery' }
export const instant = false

const VIEWS = ['all', 'gallery', 'clinic', 'events', 'general', 'blog'] as const
type View = (typeof VIEWS)[number]
const VIEW_LABEL: Record<View, string> = {
  all: 'All',
  gallery: 'In gallery',
  clinic: 'Clinic',
  events: 'Events',
  general: 'General',
  blog: 'Blog',
}
const PAGE_SIZE = 24

function text(v: unknown): { en?: string; hi?: string } {
  return isI18nText(v) ? v : {}
}

export default async function MediaLibraryPage({ searchParams }: PageProps<'/admin/content/media'>) {
  await requireRole('content')
  const sp = await searchParams
  const view: View = (VIEWS as readonly string[]).includes(String(sp.view)) ? (sp.view as View) : 'all'
  const page = Math.max(1, Number(sp.page) || 1)
  const db = serviceDb()

  let query = db
    .from('media')
    .select('id, path, url, width, height, alt, caption, album, in_gallery, sort, created_at', { count: 'exact' })
    .order('in_gallery', { ascending: false })
    .order('sort')
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (view === 'gallery') query = query.eq('in_gallery', true)
  else if (view !== 'all') query = query.eq('album', view)

  const [{ data: rows, count, error }, ...counts] = await Promise.all([
    query,
    ...VIEWS.map((v) => {
      const q = db.from('media').select('id', { count: 'exact', head: true })
      return v === 'all' ? q : v === 'gallery' ? q.eq('in_gallery', true) : q.eq('album', v)
    }),
  ])
  if (error) throw new Error(error.message)
  const hrefFor = (v: View, p = 1) => {
    const qs = new URLSearchParams()
    if (v !== 'all') qs.set('view', v)
    if (p > 1) qs.set('page', String(p))
    const s = qs.toString()
    return `/admin/content/media${s ? `?${s}` : ''}`
  }

  return (
    <>
      <PageHeader
        title="Media & gallery"
        description="Photos for the public gallery and website pages. Uploads are resized, converted to WebP and stripped of location data. Blog images uploaded from the editor also appear here."
      />

      <Card title="Upload photos" className="mb-6">
        <MediaUploader />
      </Card>

      <Tabs
        active={view}
        items={VIEWS.map((v, i) => ({ key: v, label: VIEW_LABEL[v], href: hrefFor(v), count: counts[i]?.count ?? 0 }))}
      />

      {!rows?.length ? (
        <EmptyState
          title={view === 'all' ? 'No photos yet' : `No photos in “${VIEW_LABEL[view]}”`}
          description="Upload clinic, therapy-room or event photos above. Photos marked “Show in the public gallery” appear on the Gallery page."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map((m) => {
            const alt = text(m.alt)
            const caption = text(m.caption)
            const missingAlt = !alt.en || alt.en.trim().length < 3
            return (
              <li key={m.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
                <div className="relative aspect-[4/3] bg-cream">
                  <Image
                    src={m.url}
                    alt={alt.en ?? ''}
                    fill
                    sizes="(min-width: 1280px) 18rem, (min-width: 640px) 33vw, 100vw"
                    className="object-cover"
                  />
                  <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
                    {m.in_gallery ? <Chip tone="green">In gallery</Chip> : <Chip tone="muted">Hidden</Chip>}
                    <Chip tone="neutral" className="capitalize">
                      {m.album}
                    </Chip>
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <p className="line-clamp-2 text-sm font-medium text-ink">
                    {alt.en || <span className="text-danger">No alt text</span>}
                  </p>
                  {caption.en && <p className="line-clamp-2 text-xs text-muted">{caption.en}</p>}
                  <p className="text-xs text-subtle">
                    {m.width && m.height ? `${m.width}×${m.height} · ` : ''}
                    {formatDate(m.created_at)} · order {m.sort}
                    {!alt.hi && alt.en ? ' · no Hindi alt' : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <Dialog
                      title="Edit photo"
                      wide
                      triggerClassName="h-8 px-3 text-xs"
                      trigger={
                        <>
                          <Pencil aria-hidden className="size-3.5" />
                          Edit
                        </>
                      }
                    >
                      <MediaEditForm
                        item={{ id: m.id, alt, caption, album: m.album, sort: m.sort, in_gallery: m.in_gallery }}
                      />
                    </Dialog>
                    <form action={toggleGallery}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="show" value={m.in_gallery ? '0' : '1'} />
                      <SubmitButton
                        variant="light"
                        pendingLabel="…"
                        className="h-8 px-3 text-xs"
                        confirm={!m.in_gallery && missingAlt ? 'Add English alt text in Edit first: photos without a description stay hidden.' : undefined}
                      >
                        {m.in_gallery ? (
                          <>
                            <EyeOff aria-hidden className="size-3.5" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye aria-hidden className="size-3.5" /> Show
                          </>
                        )}
                      </SubmitButton>
                    </form>
                    <CopyButton text={m.url} label="Copy URL" />
                    <form action={deleteMedia} className="ml-auto">
                      <input type="hidden" name="id" value={m.id} />
                      <SubmitButton
                        variant="light"
                        pendingLabel="…"
                        className="h-8 px-3 text-xs text-danger hover:border-danger"
                        confirm="Delete this photo permanently? Any page or blog post that uses it will show a broken image."
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                        <span className="sr-only">Delete</span>
                      </SubmitButton>
                    </form>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => hrefFor(view, p)} />
    </>
  )
}
