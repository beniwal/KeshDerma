'use client'
import { useActionState, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ImagePlus, Loader2 } from 'lucide-react'
import { Checkbox, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'
import { mediaUploaded, updateMedia } from './actions'

const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif'

type Result = { name: string; ok: boolean; message?: string }

/**
 * Upload one or more photos. Each file goes to the upload route separately (photos are often
 * larger than the server-action body limit); the alt text, caption and album apply to the batch.
 */
export function MediaUploader() {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<File[]>([])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
    setResults([])
    setError(null)
    if (!files.length) return setError('Choose at least one image.')
    if (files.length > 12) return setError('Upload up to 12 images at a time.')
    if (fd.get('in_gallery') === 'on' && String(fd.get('alt_en') ?? '').trim().length < 3) {
      return setError('Add English alt text (a short description) to show these photos in the gallery.')
    }
    const out: Result[] = []
    setBusy({ done: 0, total: files.length })
    for (const [i, file] of files.entries()) {
      if (file.size > MAX_BYTES) {
        out.push({ name: file.name, ok: false, message: 'Larger than 10 MB.' })
      } else {
        const body = new FormData()
        body.set('file', file)
        for (const k of ['album', 'alt_en', 'alt_hi', 'caption_en', 'caption_hi', 'in_gallery']) {
          const v = fd.get(k)
          if (typeof v === 'string') body.set(k, v)
        }
        try {
          const res = await fetch('/admin/content/media/upload', { method: 'POST', body })
          const json = (await res.json().catch(() => ({}))) as { error?: string }
          out.push(res.ok ? { name: file.name, ok: true } : { name: file.name, ok: false, message: json.error ?? 'Upload failed.' })
        } catch {
          out.push({ name: file.name, ok: false, message: 'Network error. Check your connection.' })
        }
      }
      setBusy({ done: i + 1, total: files.length })
    }
    setBusy(null)
    setResults(out)
    if (out.some((r) => r.ok)) {
      await mediaUploaded()
      formRef.current?.reset()
      setSelected([])
      router.refresh()
    }
  }

  const okCount = results.filter((r) => r.ok).length
  const failed = results.filter((r) => !r.ok)

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <label
        htmlFor="media-files"
        className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-ivory px-6 py-8 text-center transition-colors hover:border-green-700"
      >
        <ImagePlus aria-hidden className="size-7 text-green-700" />
        <span className="text-sm font-semibold text-ink">Choose photos</span>
        <span className="text-xs text-muted">JPG, PNG, WebP or AVIF, up to 10 MB each. Location data is removed automatically.</span>
        <input
          id="media-files"
          name="files"
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          onChange={(e) => setSelected(Array.from(e.currentTarget.files ?? []))}
        />
        {selected.length > 0 && (
          <span className="mt-1 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-800">
            {selected.length === 1 ? selected[0].name : `${selected.length} photos selected`}
          </span>
        )}
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Alt text (English)" name="alt_en" hint="Describe the photo, e.g. “Consultation room with herbal oils on a shelf”.">
          <Input name="alt_en" maxLength={300} />
        </Field>
        <Field label="Alt text (Hindi)" name="alt_hi" hint="Optional. English is used when empty.">
          <Input name="alt_hi" maxLength={300} lang="hi" />
        </Field>
        <Field label="Caption (English)" name="caption_en" hint="Optional, shown under the photo.">
          <Input name="caption_en" maxLength={500} />
        </Field>
        <Field label="Caption (Hindi)" name="caption_hi">
          <Input name="caption_hi" maxLength={500} lang="hi" />
        </Field>
        <Field label="Album" name="album">
          <Select name="album" defaultValue="clinic">
            <option value="clinic">Clinic</option>
            <option value="events">Events</option>
            <option value="general">General</option>
          </Select>
        </Field>
        <div className="flex items-end pb-2">
          <Checkbox name="in_gallery" defaultChecked label="Show in the public gallery" hint="Needs English alt text." />
        </div>
      </div>

      <p className="rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-xs text-gold-800">
        Never upload patient photos here. Before/after images go through the consent workflow in Before / after.
      </p>

      {error && (
        <p role="alert" className="rounded-xl border border-danger/25 bg-danger-50 px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      {results.length > 0 && (
        <div role="status" className="space-y-1 text-sm">
          {okCount > 0 && (
            <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-green-900">
              Uploaded {okCount} {okCount === 1 ? 'photo' : 'photos'}.
            </p>
          )}
          {failed.map((r) => (
            <p key={r.name} className="text-danger">
              {r.name}: {r.message}
            </p>
          ))}
        </div>
      )}

      <button
        type="submit"
        disabled={busy !== null}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-green-800 disabled:opacity-60"
      >
        {busy ? (
          <>
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Uploading {busy.done + 1 > busy.total ? busy.total : busy.done + 1} of {busy.total}…
          </>
        ) : (
          'Upload'
        )}
      </button>
    </form>
  )
}

export type MediaEditValues = {
  id: string
  alt: { en?: string; hi?: string }
  caption: { en?: string; hi?: string }
  album: string
  sort: number
  in_gallery: boolean
}

/** Edit dialog body for one media item. */
export function MediaEditForm({ item }: { item: MediaEditValues }) {
  const [state, action] = useActionState(updateMedia, initialActionState)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={item.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Alt text (English)" name="alt_en" error={fe.alt_en} hint="Required for gallery photos.">
          <Input name="alt_en" defaultValue={item.alt.en ?? ''} maxLength={300} invalid={Boolean(fe.alt_en)} />
        </Field>
        <Field label="Alt text (Hindi)" name="alt_hi" error={fe.alt_hi}>
          <Input name="alt_hi" defaultValue={item.alt.hi ?? ''} maxLength={300} lang="hi" />
        </Field>
        <Field label="Caption (English)" name="caption_en" error={fe.caption_en}>
          <Textarea name="caption_en" defaultValue={item.caption.en ?? ''} maxLength={500} rows={2} />
        </Field>
        <Field label="Caption (Hindi)" name="caption_hi" error={fe.caption_hi}>
          <Textarea name="caption_hi" defaultValue={item.caption.hi ?? ''} maxLength={500} rows={2} lang="hi" />
        </Field>
        <Field label="Album" name="album" error={fe.album}>
          <Select name="album" defaultValue={item.album}>
            <option value="clinic">Clinic</option>
            <option value="events">Events</option>
            <option value="general">General</option>
            <option value="blog">Blog</option>
          </Select>
        </Field>
        <Field label="Order" name="sort" error={fe.sort} hint="Lower numbers appear first.">
          <Input name="sort" type="number" defaultValue={item.sort} min={-9999} max={9999} />
        </Field>
      </div>
      <Checkbox name="in_gallery" defaultChecked={item.in_gallery} label="Show in the public gallery" />
      <FormNotice state={state} />
      <SubmitButton>Save</SubmitButton>
    </form>
  )
}
