import 'server-only'
import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import { serviceDb } from '@/lib/supabase/clients'
import { env } from '@/lib/env'

export const PUBLIC_BUCKET = 'public-media'
export const PRIVATE_BUCKET = 'private-docs'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export class UploadError extends Error {}

function assertImage(file: File) {
  if (!file || typeof file === 'string' || file.size === 0) throw new UploadError('Choose an image to upload.')
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError('Images must be smaller than 10 MB.')
  if (!IMAGE_TYPES.includes(file.type)) throw new UploadError('Upload a JPG, PNG, WebP or AVIF image.')
}

/**
 * Normalise an uploaded image for the web: auto-rotate, strip EXIF/GPS metadata,
 * cap the longest side and encode as WebP.
 */
export async function processImage(file: File, maxSide = 2000): Promise<{ data: Buffer; width: number; height: number }> {
  assertImage(file)
  const input = Buffer.from(await file.arrayBuffer())
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true }) // sharp drops metadata unless withMetadata() is called
  return { data, width: info.width, height: info.height }
}

export function publicUrl(path: string): string {
  return `${env.supabaseUrl}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}`
}

/**
 * Upload an image to the public bucket and register it in the media library.
 * Call only after requireRole(...) in an admin server action.
 */
export async function uploadPublicImage(
  file: File,
  opts: {
    folder: 'gallery' | 'blog' | 'pages' | 'doctors' | 'general'
    album?: 'clinic' | 'events' | 'blog' | 'general'
    alt?: { en: string; hi?: string }
    caption?: { en: string; hi?: string }
    inGallery?: boolean
    createdBy?: string
    maxSide?: number
  },
): Promise<{ id: string; url: string; path: string; width: number; height: number }> {
  const { data, width, height } = await processImage(file, opts.maxSide)
  const path = `${opts.folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.webp`
  const db = serviceDb()
  const { error } = await db.storage.from(PUBLIC_BUCKET).upload(path, data, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: false,
  })
  if (error) throw new UploadError(`Upload failed: ${error.message}`)
  const url = publicUrl(path)
  const { data: row, error: insErr } = await db
    .from('media')
    .insert({
      path,
      url,
      width,
      height,
      alt: opts.alt ?? { en: '' },
      caption: opts.caption ?? { en: '' },
      album: opts.album ?? (opts.folder === 'blog' ? 'blog' : 'general'),
      in_gallery: opts.inGallery ?? false,
      created_by: opts.createdBy ?? null,
    })
    .select('id')
    .single()
  if (insErr) throw new UploadError(`Could not save media record: ${insErr.message}`)
  return { id: row.id, url, path, width, height }
}

/** Upload a file (image or PDF) to the private bucket. Returns its storage path. */
export async function uploadPrivateFile(
  file: File,
  folder: 'consents' | 'results' | 'invoices',
  opts: { processImages?: boolean } = {},
): Promise<string> {
  if (!file || typeof file === 'string' || file.size === 0) throw new UploadError('Choose a file to upload.')
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError('Files must be smaller than 10 MB.')
  const isPdf = file.type === 'application/pdf'
  if (!isPdf && !IMAGE_TYPES.includes(file.type)) throw new UploadError('Upload a PDF, JPG, PNG or WebP file.')
  let body: Buffer
  let contentType = file.type
  let ext = isPdf ? 'pdf' : 'webp'
  if (!isPdf && opts.processImages !== false) {
    body = (await processImage(file, 2400)).data
    contentType = 'image/webp'
  } else {
    body = Buffer.from(await file.arrayBuffer())
    if (!isPdf) ext = file.type.split('/')[1]
  }
  const path = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`
  const { error } = await serviceDb().storage.from(PRIVATE_BUCKET).upload(path, body, { contentType, upsert: false })
  if (error) throw new UploadError(`Upload failed: ${error.message}`)
  return path
}

/** Upload raw bytes (e.g. a generated invoice PDF) to the private bucket at a fixed path. */
export async function putPrivateBytes(path: string, bytes: Buffer, contentType: string): Promise<void> {
  const { error } = await serviceDb().storage.from(PRIVATE_BUCKET).upload(path, bytes, { contentType, upsert: true })
  if (error) throw new Error(`Private upload failed: ${error.message}`)
}

/** Short-lived signed URL for a private object (consent forms, invoices). */
export async function signedPrivateUrl(path: string, expiresInSeconds = 300): Promise<string | null> {
  const { data, error } = await serviceDb().storage.from(PRIVATE_BUCKET).createSignedUrl(path, expiresInSeconds)
  if (error) return null
  return data.signedUrl
}

export async function downloadPrivate(path: string): Promise<Buffer | null> {
  const { data, error } = await serviceDb().storage.from(PRIVATE_BUCKET).download(path)
  if (error || !data) return null
  return Buffer.from(await data.arrayBuffer())
}

/**
 * Copy a private object into the public bucket (used when a consented before/after case is published).
 * Returns the public URL.
 */
export async function publishPrivateImage(privatePath: string, publicFolder: 'results'): Promise<{ url: string; path: string }> {
  const bytes = await downloadPrivate(privatePath)
  if (!bytes) throw new Error('Source image not found')
  const path = `${publicFolder}/${randomUUID()}.webp`
  const { error } = await serviceDb().storage.from(PUBLIC_BUCKET).upload(path, bytes, {
    contentType: 'image/webp',
    cacheControl: '3600',
  })
  if (error) throw new Error(`Publish failed: ${error.message}`)
  return { url: publicUrl(path), path }
}

/** Delete public objects by their public URLs (e.g. when consent is withdrawn). */
/** Delete files from the private bucket. Missing paths are ignored; errors are logged, never thrown. */
export async function removePrivate(paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => Boolean(p))
  if (!list.length) return
  const { error } = await serviceDb().storage.from(PRIVATE_BUCKET).remove(list)
  if (error) console.error('[storage] private remove failed', error.message)
}

export async function removePublicByUrl(urls: (string | null | undefined)[]): Promise<void> {
  const prefix = `${env.supabaseUrl}/storage/v1/object/public/${PUBLIC_BUCKET}/`
  const paths = urls.filter((u): u is string => Boolean(u && u.startsWith(prefix))).map((u) => u.slice(prefix.length))
  if (paths.length) await serviceDb().storage.from(PUBLIC_BUCKET).remove(paths)
}
