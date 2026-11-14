import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { publicDb } from '@/lib/supabase/clients'
import { TAGS } from '@/lib/cache-tags'
import { isI18nText, type I18nText } from '@/lib/i18n-text'
import type { Database } from '@/lib/supabase/database.types'

export type MediaRow = Database['public']['Tables']['media']['Row']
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
  const { data, error } = await publicDb()
    .from('media')
    .select('id, url, width, height, alt, caption, album, sort, created_at')
    .eq('in_gallery', true)
    .order('sort')
    .order('created_at', { ascending: false })
  if (error) throw new Error(`media: ${error.message}`)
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
