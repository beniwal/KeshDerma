/**
 * YouTube helpers shared by the admin forms and the public video cards. Pure, no server imports.
 */

const ID = /^[A-Za-z0-9_-]{11}$/

const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
])

/**
 * Extract the 11-character video id from a YouTube URL or a bare id.
 * Accepts watch?v=, youtu.be/, /embed/, /shorts/, /live/ and /v/ links. Returns null when none is found.
 */
export function parseYouTubeId(input: string | null | undefined): string | null {
  const raw = (input ?? '').trim()
  if (!raw) return null
  if (ID.test(raw)) return raw

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  if (!HOSTS.has(url.hostname.toLowerCase())) return null

  const host = url.hostname.toLowerCase()
  const parts = url.pathname.split('/').filter(Boolean)
  let candidate: string | null = null

  if (host.endsWith('youtu.be')) {
    candidate = parts[0] ?? null
  } else if (parts[0] === 'watch' || parts.length === 0) {
    candidate = url.searchParams.get('v')
  } else if (['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0])) {
    candidate = parts[1] ?? null
  } else if (url.searchParams.get('v')) {
    candidate = url.searchParams.get('v')
  }

  return candidate && ID.test(candidate) ? candidate : null
}

export function youTubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
}

/** Privacy-enhanced embed that starts playing (the facade is only replaced after a click). */
export function youTubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`
}

export function youTubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`
}
