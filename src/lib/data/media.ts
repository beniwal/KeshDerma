import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { asc, desc, eq } from 'drizzle-orm'
import { db, media } from '@/lib/db'
import { TAGS } from '@/lib/cache-tags'
import { isI18nText, type I18nText } from '@/lib/i18n-text'
import type { Row } from '@/lib/db/types'

export type MediaRow = Row<'media'>
export type MediaAlbum = 'clinic' | 'events' | 'blog' | 'general'

export const MEDIA_ALBUMS: readonly MediaAlbum[] = ['clinic', 'events', 'general', 'blog']

export type GalleryMedia = {
  id: string
  url: string
  width: number | null
  height: number | null
  alt: I18nText
  caption: I18nText
  album: MediaAlbum
  sort: number
}

function asText(v: unknown): I18nText {
  return isI18nText(v) ? v : { en: '' }
}

/** Gallery photos (media rows with in_gallery = true), ordered. Cached until the media library changes. */
export async function getGalleryMedia(): Promise<GalleryMedia[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.media)
  const data = db
    .select({
      id: media.id,
      url: media.url,
      width: media.width,
      height: media.height,
      alt: media.alt,
      caption: media.caption,
      album: media.album,
      sort: media.sort,
    })
    .from(media)
    .where(eq(media.in_gallery, true))
    .orderBy(asc(media.sort), desc(media.created_at))
    .all()
  return data.map((m) => ({
    id: m.id,
    url: m.url,
    width: m.width,
    height: m.height,
    alt: asText(m.alt),
    caption: asText(m.caption),
    album: (MEDIA_ALBUMS as readonly string[]).includes(m.album) ? (m.album as MediaAlbum) : 'general',
    sort: m.sort,
  }))
}
