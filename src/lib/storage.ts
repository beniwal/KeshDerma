import 'server-only'
import sharp from 'sharp'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { db, media } from '@/lib/db'
import { PRIVATE_DIR, UPLOAD_DIR } from '@/lib/db/connection'
import { signValue } from '@/lib/security/tokens'

/**
 * Files live on disk next to the database (DATA_DIR):
 * - public images in uploads/, served at /uploads/<path> (src/app/uploads/[...path]/route.ts)
 * - private documents in private/ (consent forms, before/after originals, invoice PDFs), served only
 *   through short-lived signed links (src/app/api/files/[...path]/route.ts)
 */
export const PUBLIC_PREFIX = '/uploads/'

// One image at a time and no cache: uploads are rare, and the server's memory is shared.
sharp.concurrency(1)
sharp.cache(false)

/** Resolves a stored path inside `root`, refusing anything that would step outside it. */
export function resolveIn(root: string, relative: string): string | null {
  const target = path.resolve(/*turbopackIgnore: true*/ root, relative)
  return target.startsWith(root + path.sep) ? target : null
}

async function writeFile(root: string, relative: string, bytes: Buffer, overwrite: boolean): Promise<void> {
  const target = resolveIn(root, relative)
  if (!target) throw new UploadError('Invalid file path.')
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, bytes, { flag: overwrite ? 'w' : 'wx' })
}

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

export function publicUrl(relative: string): string {
  return `${PUBLIC_PREFIX}${relative}`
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
  const relative = `${opts.folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.webp`
  await writeFile(UPLOAD_DIR, relative, data, false)
  const url = publicUrl(relative)
  try {
    const row = db
      .insert(media)
      .values({
        path: relative,
        url,
        width,
        height,
        alt: opts.alt ?? { en: '' },
        caption: opts.caption ?? { en: '' },
        album: opts.album ?? (opts.folder === 'blog' ? 'blog' : 'general'),
        in_gallery: opts.inGallery ?? false,
        created_by: opts.createdBy ?? null,
      })
      .returning({ id: media.id })
      .get()
    return { id: row.id, url, path: relative, width, height }
  } catch (err) {
    await removePublicByUrl([url])
    throw new UploadError(`Could not save media record: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/** Save a file (image or PDF) to private storage. Returns its storage path. */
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
  let ext = isPdf ? 'pdf' : 'webp'
  if (!isPdf && opts.processImages !== false) {
    body = (await processImage(file, 2400)).data
  } else {
    body = Buffer.from(await file.arrayBuffer())
    if (!isPdf) ext = file.type.split('/')[1]
  }
  const relative = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`
  await writeFile(PRIVATE_DIR, relative, body, false)
  return relative
}

/**
 * Photos a patient attached when booking: re-encoded (rotated, metadata and GPS stripped, WebP)
 * and saved privately under intake/<appointment id>/. Staff see them only through signed links.
 * Returns the storage paths of the photos that were saved; a photo that fails is logged and skipped.
 */
export async function saveIntakePhotos(appointmentId: string, files: File[]): Promise<string[]> {
  if (!/^[0-9a-f-]{36}$/.test(appointmentId)) return []
  const saved: string[] = []
  for (const [i, file] of files.entries()) {
    try {
      const { data } = await processImage(file, 1600)
      const relative = `intake/${appointmentId}/${i + 1}-${randomUUID().slice(0, 8)}.webp`
      await writeFile(PRIVATE_DIR, relative, data, false)
      saved.push(relative)
    } catch (err) {
      console.error('[storage] intake photo skipped', err instanceof Error ? err.message : err)
    }
  }
  return saved
}

/** Save raw bytes (e.g. a generated invoice PDF) to private storage at a fixed path, replacing any file there. */
export async function putPrivateBytes(relative: string, bytes: Buffer): Promise<void> {
  await writeFile(PRIVATE_DIR, relative, bytes, true)
}

/** Short-lived signed link to a private file (consent forms, before/after originals). */
export async function signedPrivateUrl(relative: string, expiresInSeconds = 300): Promise<string | null> {
  if (!resolveIn(PRIVATE_DIR, relative)) return null
  return `/api/files/${relative.split('/').map(encodeURIComponent).join('/')}?t=${encodeURIComponent(signValue(relative, expiresInSeconds))}`
}

export async function downloadPrivate(relative: string): Promise<Buffer | null> {
  const target = resolveIn(PRIVATE_DIR, relative)
  if (!target) return null
  try {
    return await fs.readFile(target)
  } catch {
    return null
  }
}

/**
 * Copy a private file into public storage (used when a consented before/after case is published).
 * Returns the public URL.
 */
export async function publishPrivateImage(privatePath: string, publicFolder: 'results'): Promise<{ url: string; path: string }> {
  const bytes = await downloadPrivate(privatePath)
  if (!bytes) throw new Error('Source image not found')
  const relative = `${publicFolder}/${randomUUID()}.webp`
  await writeFile(UPLOAD_DIR, relative, bytes, false)
  return { url: publicUrl(relative), path: relative }
}

async function removeIn(root: string, relatives: string[]): Promise<void> {
  for (const relative of relatives) {
    const target = resolveIn(root, relative)
    if (!target) continue
    try {
      await fs.rm(target, { force: true })
    } catch (err) {
      console.error('[storage] remove failed', relative, err instanceof Error ? err.message : err)
    }
  }
}

/** Delete private files. Missing paths are ignored; errors are logged, never thrown. */
export async function removePrivate(paths: (string | null | undefined)[]): Promise<void> {
  await removeIn(PRIVATE_DIR, paths.filter((p): p is string => Boolean(p)))
}

/** Delete public files by their public URLs (e.g. when consent is withdrawn). */
export async function removePublicByUrl(urls: (string | null | undefined)[]): Promise<void> {
  await removeIn(
    UPLOAD_DIR,
    urls.filter((u): u is string => Boolean(u?.startsWith(PUBLIC_PREFIX))).map((u) => u.slice(PUBLIC_PREFIX.length)),
  )
}
