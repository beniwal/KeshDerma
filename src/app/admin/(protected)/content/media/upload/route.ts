import { revalidateTag } from 'next/cache'
import { can, getStaff, needsMfa } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { UploadError, uploadPublicImage } from '@/lib/storage'

/**
 * Upload one photo to the media library (public storage, folder "gallery"). A route handler
 * rather than a server action because photos are often larger than the 1 MB server-action body
 * limit. Same checks as an admin action: same-origin request, staff session, two-factor where
 * required and the `content` permission.
 */
const ALBUMS = ['clinic', 'events', 'general'] as const

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function text(form: FormData, name: string, max: number): string {
  return String(form.get(name) ?? '')
    .trim()
    .slice(0, max)
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return json(403, { error: 'Cross-site upload refused.' })

  const user = await getStaff()
  if (!user || (await needsMfa(user))) return json(401, { error: 'Your session has expired. Sign in again.' })
  if (!can(user, 'content')) return json(403, { error: 'You do not have access to the media library.' })

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return json(400, { error: 'The upload could not be read. Images must be smaller than 10 MB.' })
  }
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return json(400, { error: 'Choose an image to upload.' })
  const albumRaw = text(form, 'album', 20)
  const album = (ALBUMS as readonly string[]).includes(albumRaw) ? (albumRaw as (typeof ALBUMS)[number]) : 'clinic'
  const altEn = text(form, 'alt_en', 300)
  const altHi = text(form, 'alt_hi', 300)
  const capEn = text(form, 'caption_en', 500)
  const capHi = text(form, 'caption_hi', 500)
  // Gallery photos need English alt text; without it the photo is stored but kept hidden.
  const inGallery = form.get('in_gallery') === 'on' && altEn.length >= 3

  try {
    const res = await uploadPublicImage(file, {
      folder: 'gallery',
      album,
      alt: { en: altEn, ...(altHi ? { hi: altHi } : {}) },
      caption: { en: capEn, ...(capHi ? { hi: capHi } : {}) },
      inGallery,
      createdBy: user.id,
    })
    await audit(user, 'media.upload', 'media', res.id, { after: { path: res.path, album, in_gallery: inGallery } })
    revalidateTag(TAGS.media, 'max')
    return json(200, { ok: true, id: res.id, url: res.url, inGallery })
  } catch (err) {
    return json(400, { error: err instanceof UploadError ? err.message : 'Upload failed. Please try again.' })
  }
}
