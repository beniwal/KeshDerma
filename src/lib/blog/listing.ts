/**
 * Pure helpers for blog lists: pagination, sub-brand of a post and the matching booking service.
 * No server or DOM dependencies (unit tested directly).
 */
export type BlogBrand = 'kesh' | 'derma' | 'both'

/** Page 1 shows a featured post plus a grid; later pages show the grid only. */
export const FIRST_PAGE_SIZE = 4
export const PAGE_SIZE = 6

export function paginate(total: number, requested: number): { start: number; end: number; page: number; pages: number } {
  const pages = total <= FIRST_PAGE_SIZE ? 1 : 1 + Math.ceil((total - FIRST_PAGE_SIZE) / PAGE_SIZE)
  const page = Number.isInteger(requested) && requested >= 1 ? Math.min(requested, Math.max(pages, 1)) : 1
  if (page === 1) return { start: 0, end: Math.min(total, FIRST_PAGE_SIZE), page, pages }
  const start = FIRST_PAGE_SIZE + (page - 2) * PAGE_SIZE
  return { start, end: Math.min(total, start + PAGE_SIZE), page, pages }
}

/** A post's sub-brand: its first single-brand category decides (hair = kesh, skin = derma). */
export function postBrand(categories: { brand: BlogBrand }[]): BlogBrand {
  return categories.find((c) => c.brand !== 'both')?.brand ?? 'both'
}

/** Booking link service for a sub-brand. */
export function bookingServiceFor(brand: BlogBrand): string | null {
  return brand === 'kesh' ? 'hair-consultation' : brand === 'derma' ? 'skin-consultation' : null
}

/** Small deterministic hash, used to vary generated covers per post. */
export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** True for text that contains Devanagari (used to keep OG images in a script the renderer can shape). */
export function hasDevanagari(s: string): boolean {
  return /[ऀ-ॿ]/.test(s)
}
