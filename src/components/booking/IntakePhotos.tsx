'use client'
import { useEffect, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { format } from '@/i18n/translate'
import { INTAKE } from '@/lib/booking/intake'

/**
 * Optional photos of the concern for the booking form. In the browser each photo is downsized
 * (longest side 1600px, JPEG) before the form is sent, which keeps uploads quick on mobile data and
 * also turns HEIC photos into JPEG where the browser can read them. Without JavaScript the files
 * are sent as chosen and the server checks them.
 */
export function IntakePhotos({
  label,
  optional,
  hint,
  chosenLabel,
  preparingLabel,
  error,
  onPreparing,
}: {
  label: string
  optional: string
  hint: string
  chosenLabel: string
  preparingLabel: string
  error?: string
  onPreparing: (preparing: boolean) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [previews, setPreviews] = useState<string[]>([])
  const [preparing, setPreparing] = useState(false)
  const run = useRef(0)

  // Free the preview URLs when they are replaced or the field goes away.
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])
  useEffect(() => () => onPreparing(false), [onPreparing])

  async function onChange() {
    const el = inputRef.current
    if (!el?.files) return
    const picked = Array.from(el.files).slice(0, INTAKE.maxPhotos)
    const id = ++run.current
    setPreparing(true)
    onPreparing(true)
    const files = await Promise.all(picked.map(downsize))
    if (id !== run.current) return // a newer selection replaced this one
    try {
      const dt = new DataTransfer()
      files.forEach((f) => dt.items.add(f))
      el.files = dt.files
    } catch {
      // Older browsers without a DataTransfer constructor send the photos as chosen.
    }
    setPreviews(files.map((f) => URL.createObjectURL(f)))
    setPreparing(false)
    onPreparing(false)
  }

  return (
    <div>
      <label htmlFor="bk-photos" className="mb-1.5 block text-sm font-semibold text-ink">
        {label} <span className="font-normal text-muted">({optional})</span>
      </label>
      <label
        htmlFor="bk-photos"
        className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-white px-4 py-4 text-[0.95rem] text-ink/80 transition-colors hover:border-green-700"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700">
          <ImagePlus className="size-5" aria-hidden />
        </span>
        <input
          ref={inputRef}
          id="bk-photos"
          name="photos"
          type="file"
          accept="image/*"
          multiple
          onChange={onChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'bk-photos-err' : 'bk-photos-hint'}
          className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-green-700 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
        />
      </label>
      {(preparing || previews.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
          {previews.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img key={url} src={url} alt="" className="size-16 rounded-xl border border-line object-cover" />
          ))}
          <span className="text-sm text-muted">{preparing ? preparingLabel : format(chosenLabel, { count: previews.length })}</span>
        </div>
      )}
      {error ? (
        <p id="bk-photos-err" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : (
        <p id="bk-photos-hint" className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Downsize one photo to JPEG in the browser; returns the original if it can't be read. */
async function downsize(file: File): Promise<File> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) return file
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, INTAKE.resizeMaxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', INTAKE.resizeQuality))
    if (!blob) return file
    const name = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  }
}
