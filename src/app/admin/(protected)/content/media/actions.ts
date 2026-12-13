'use server'
import { updateTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { db, media } from '@/lib/db'
import { withTx } from '@/lib/db/tx'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { publicUrl, removePublicByUrl } from '@/lib/storage'
import { bool, failure, str, success, zodFailure, type ActionState } from '@/lib/admin/action-state'

const ALBUMS = ['clinic', 'events', 'general', 'blog'] as const

const editSchema = z.object({
  id: z.uuid(),
  alt_en: z.string().max(300, 'Keep alt text under 300 characters.'),
  alt_hi: z.string().max(300, 'Keep alt text under 300 characters.'),
  caption_en: z.string().max(500, 'Keep captions under 500 characters.'),
  caption_hi: z.string().max(500, 'Keep captions under 500 characters.'),
  album: z.enum(ALBUMS),
  sort: z.coerce.number().int().min(-9999).max(9999),
  in_gallery: z.boolean(),
})

/** Edit alt text, caption (EN/HI), album, order and gallery visibility of one media item. */
export async function updateMedia(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const parsed = editSchema.safeParse({
    id: str(fd, 'id'),
    alt_en: str(fd, 'alt_en'),
    alt_hi: str(fd, 'alt_hi'),
    caption_en: str(fd, 'caption_en'),
    caption_hi: str(fd, 'caption_hi'),
    album: str(fd, 'album'),
    sort: str(fd, 'sort') || '0',
    in_gallery: bool(fd, 'in_gallery'),
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const v = parsed.data
  if (v.in_gallery && v.alt_en.length < 3) {
    return failure('Add English alt text before showing a photo in the gallery.', { alt_en: 'Describe the photo for screen readers.' })
  }
  const [before] = await db
    .select({ alt: media.alt, caption: media.caption, album: media.album, sort: media.sort, in_gallery: media.in_gallery })
    .from(media)
    .where(eq(media.id, v.id))
  if (!before) return failure('This image no longer exists.')
  const after = {
    alt: { en: v.alt_en, ...(v.alt_hi ? { hi: v.alt_hi } : {}) },
    caption: { en: v.caption_en, ...(v.caption_hi ? { hi: v.caption_hi } : {}) },
    album: v.album,
    sort: v.sort,
    in_gallery: v.in_gallery,
  }
  await db.update(media).set(after).where(eq(media.id, v.id))
  await audit(user, 'media.update', 'media', v.id, { before, after })
  updateTag(TAGS.media)
  return success('Saved.')
}

/** One-click show/hide in the public gallery. */
export async function toggleGallery(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const show = str(fd, 'show') === '1'
  const updated = await withTx(db, async (tx) => {
    if (show) {
      // Locked so an edit clearing the alt text cannot land between this check and the update.
      const [data] = await tx.select({ alt: media.alt }).from(media).where(eq(media.id, id)).for('update')
      const alt = (data?.alt ?? {}) as { en?: string }
      // Accessibility: gallery photos need a description. The edit dialog explains this.
      if (!alt.en || alt.en.trim().length < 3) return false
    }
    await tx.update(media).set({ in_gallery: show }).where(eq(media.id, id))
    return true
  })
  if (!updated) return
  await audit(user, show ? 'media.gallery_show' : 'media.gallery_hide', 'media', id, { after: { in_gallery: show } })
  updateTag(TAGS.media)
}

/** Delete the stored file and its media row. */
export async function deleteMedia(fd: FormData): Promise<void> {
  const user = await requireRole('content')
  const id = z.uuid().parse(str(fd, 'id'))
  const [row] = await db
    .select({ id: media.id, path: media.path, url: media.url, alt: media.alt, album: media.album, in_gallery: media.in_gallery })
    .from(media)
    .where(eq(media.id, id))
  if (!row) return
  // Removed by its stored path; failures are logged by the storage helper, never thrown.
  await removePublicByUrl([publicUrl(row.path)])
  await db.delete(media).where(eq(media.id, id))
  await audit(user, 'media.delete', 'media', id, { before: row })
  updateTag(TAGS.media)
}

/** Called by the uploader after a batch so the gallery shows new photos immediately. */
export async function mediaUploaded(): Promise<void> {
  await requireRole('content')
  updateTag(TAGS.media)
}
