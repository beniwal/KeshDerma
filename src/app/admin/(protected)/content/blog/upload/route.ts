import { can, getStaff, needsMfa } from '@/lib/auth/staff'
import { UploadError, uploadPublicImage } from '@/lib/storage'

/**
 * Upload a blog image (cover or in-article) to the public bucket and return its URL.
 * A route handler rather than a server action because photos are often larger than the 1 MB
 * server-action body limit. Same checks as an admin action: staff session, two-factor where
 * required, the `content` permission and a same-origin request.
 */
function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return json(403, { error: 'Cross-site upload refused.' })

  const user = await getStaff()
  if (!user || (await needsMfa(user))) return json(401, { error: 'Your session has expired. Sign in again.' })
  if (!can(user, 'content')) return json(403, { error: 'You do not have access to the blog.' })

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return json(400, { error: 'The upload could not be read. Images must be smaller than 10 MB.' })
  }
  const file = form.get('file')
  const kind = form.get('kind') === 'cover' ? 'cover' : 'inline'
  const alt = String(form.get('alt') ?? '').trim().slice(0, 300)
  if (!(file instanceof File) || file.size === 0) return json(400, { error: 'Choose an image to upload.' })

  try {
    const res = await uploadPublicImage(file, {
      folder: 'blog',
      album: 'blog',
      alt: { en: alt },
      createdBy: user.id,
      // Covers are shown full width; in-article images sit inside a ~44rem column.
      maxSide: kind === 'cover' ? 2000 : 1600,
    })
    return json(200, { ok: true, url: res.url, width: res.width, height: res.height })
  } catch (err) {
    return json(400, { error: err instanceof UploadError ? err.message : 'Upload failed. Please try again.' })
  }
}
