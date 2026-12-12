/**
 * Pure helpers for content pages (conditions, treatments, services): the zod schema for the
 * structured `body` JSON, cleaning of editor input, tolerant normalisation for public rendering,
 * and small presentation helpers. No server-only imports, so unit tests and client components
 * can use it.
 */
import { z } from 'zod'
import { MARKETING_ICON_NAMES } from '@/components/marketing/icons'
import type { Brand, ContentBody, PageType } from '@/lib/data/content'

/** Same rule as the database check constraint on content_pages.slug. */
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= 80 && SLUG_RE.test(slug)
}

export const PAGE_TYPES = ['condition', 'treatment', 'service'] as const satisfies readonly PageType[]
export const BRANDS = ['kesh', 'derma', 'both'] as const satisfies readonly Brand[]
export const PAGE_LOCALES = ['en', 'hi'] as const
export const PAGE_STATUSES = ['draft', 'published'] as const

/** Lucide icon names the public site can render for a page. Single source: src/components/marketing/icons.ts. */
export const CONTENT_ICONS = MARKETING_ICON_NAMES
export type ContentIconName = (typeof CONTENT_ICONS)[number]

// ----------------------------------------------------------------------------- body schema

const text = (max: number, label = 'This field') =>
  z.string().trim().min(1, `${label} cannot be empty.`).max(max, `${label} must be at most ${max} characters.`)

const list = (maxItems: number, maxLen: number) => z.array(text(maxLen, 'Each item')).max(maxItems, `At most ${maxItems} items.`)

const step = z.object({ title: text(140, 'Step title'), text: text(1500, 'Step text') })

export const contentBodySchema = z
  .object({
    alternateName: z.string().trim().max(120).optional(),
    overview: list(12, 4000).optional(),
    symptoms: list(24, 500).optional(),
    causes: list(24, 500).optional(),
    ayurvedaView: list(12, 4000).optional(),
    approach: z.array(step).max(12).optional(),
    procedure: z.array(step).max(12).optional(),
    suitableFor: list(20, 500).optional(),
    notSuitableFor: list(20, 500).optional(),
    duration: z.string().trim().max(800).optional(),
    lifestyle: list(20, 600).optional(),
    redFlags: list(12, 600).optional(),
    comparison: z
      .object({
        title: text(160, 'Comparison title'),
        intro: z.string().trim().max(800).optional(),
        columns: z
          .array(z.object({ name: text(80, 'Column name'), points: list(10, 400).min(1, 'Add at least one point.') }))
          .min(2, 'A comparison needs at least two columns.')
          .max(4, 'At most four columns.'),
      })
      .optional(),
    faqs: z.array(z.object({ q: text(300, 'Question'), a: text(3000, 'Answer') })).max(20).optional(),
  })
  .strict()

// Compile-time check that the schema and the ContentBody type agree.
type SchemaBody = z.infer<typeof contentBodySchema>
type Assert<T extends true> = T
export type _BodyMatches = Assert<SchemaBody extends ContentBody ? (ContentBody extends SchemaBody ? true : false) : false>

// ----------------------------------------------------------------------------- cleaning editor input

const s = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function strings(v: unknown): string[] {
  return arr(v).map(s).filter(Boolean)
}

function pairs<K extends string>(v: unknown, a: K, b: K): Record<K, string>[] {
  return arr(v)
    .filter(isObj)
    .map((row) => ({ [a]: s(row[a]), [b]: s(row[b]) }) as Record<K, string>)
    .filter((row) => row[a] || row[b])
}

/**
 * Tidy raw editor input before validation: trims text, drops blank rows and empty sections, and
 * removes unknown keys. Half-filled rows (a question without an answer) are kept so validation
 * can point at them.
 */
export function cleanBody(input: unknown): ContentBody {
  const src = isObj(input) ? input : {}
  const out: Record<string, unknown> = {}
  const setStr = (k: string) => {
    const v = s(src[k])
    if (v) out[k] = v
  }
  const setList = (k: string) => {
    const v = strings(src[k])
    if (v.length) out[k] = v
  }
  setStr('alternateName')
  setList('overview')
  setList('symptoms')
  setList('causes')
  setList('ayurvedaView')
  for (const k of ['approach', 'procedure'] as const) {
    const v = pairs(src[k], 'title', 'text')
    if (v.length) out[k] = v
  }
  setList('suitableFor')
  setList('notSuitableFor')
  setStr('duration')
  setList('lifestyle')
  setList('redFlags')
  if (isObj(src.comparison)) {
    const c = src.comparison
    const columns = arr(c.columns)
      .filter(isObj)
      .map((col) => ({ name: s(col.name), points: strings(col.points) }))
      .filter((col) => col.name || col.points.length)
    const title = s(c.title)
    const intro = s(c.intro)
    if (title || intro || columns.length) out.comparison = { title, ...(intro ? { intro } : {}), columns }
  }
  const faqs = pairs(src.faqs, 'q', 'a')
  if (faqs.length) out.faqs = faqs
  return out as ContentBody
}

/** Clean then validate editor input. */
export function parseBody(input: unknown) {
  return contentBodySchema.safeParse(cleanBody(input))
}

/**
 * Tolerant read of a stored body for public rendering: keeps every well-formed part and silently
 * drops malformed ones, so one bad row never breaks a page.
 */
export function normalizeBody(raw: unknown): ContentBody {
  const body = cleanBody(raw)
  const ok = <T>(v: T[] | undefined, pred: (x: T) => boolean) => (v ? v.filter(pred) : undefined)
  const filled = (x: { title: string; text: string }) => Boolean(x.title && x.text)
  const result: ContentBody = {
    ...body,
    approach: ok(body.approach, filled),
    procedure: ok(body.procedure, filled),
    faqs: ok(body.faqs, (f) => Boolean(f.q && f.a)),
  }
  if (result.comparison) {
    const columns = result.comparison.columns.filter((c) => c.name && c.points.length)
    result.comparison = columns.length >= 2 && result.comparison.title ? { ...result.comparison, columns } : undefined
  }
  for (const k of Object.keys(result) as (keyof ContentBody)[]) {
    const v = result[k]
    if (v === undefined || (Array.isArray(v) && v.length === 0)) delete result[k]
  }
  return result
}

// ----------------------------------------------------------------------------- page fields

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters.`)
    .transform((v) => (v === '' ? null : v))

/** Top-level columns an editor can set (body is validated separately). */
export const pageFieldsSchema = z.object({
  type: z.enum(PAGE_TYPES),
  slug: z
    .string()
    .trim()
    .min(1, 'Enter a slug.')
    .max(80, 'At most 80 characters.')
    .regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens, e.g. "hair-fall".'),
  locale: z.enum(PAGE_LOCALES),
  brand: z.enum(BRANDS),
  title: z.string().trim().min(2, 'Enter a title.').max(120, 'At most 120 characters.'),
  headline: optionalText(160),
  summary: optionalText(500),
  icon: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v))
    .refine((v) => v === null || (CONTENT_ICONS as readonly string[]).includes(v), 'Choose an icon from the list.'),
  hero_image: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https?:\/\//.test(v) || v.startsWith('/'), 'Use a full https:// URL or a site path starting with "/".')
    .transform((v) => (v === '' ? null : v)),
  related_slugs: z.array(z.string().regex(SLUG_RE)).max(24),
  seo_title: optionalText(120),
  seo_description: optionalText(320),
  seo_keywords: optionalText(500).optional(),
  sort: z.coerce.number().int('Use a whole number.').min(0).max(100000),
})
export type PageFields = z.infer<typeof pageFieldsSchema>

/** Split a comma/space/newline separated slug list, dropping duplicates and the page's own slug. */
export function parseSlugList(value: string, self?: string): string[] {
  const seen = new Set<string>()
  for (const part of value.split(/[\s,]+/)) {
    const slug = part.trim().toLowerCase()
    if (slug && slug !== self) seen.add(slug)
  }
  return [...seen]
}

// ----------------------------------------------------------------------------- presentation helpers

/** Booking service slug for a sub-brand (workstream 4's booking flow preselects it). */
export function consultationServiceFor(brand: Brand): string | undefined {
  return brand === 'kesh' ? 'hair-consultation' : brand === 'derma' ? 'skin-consultation' : undefined
}

/**
 * Which comparison column describes the page itself (to highlight it), by name match.
 * Returns -1 when no column clearly matches.
 */
export function selfColumnIndex(pageTitle: string, columns: { name: string }[]): number {
  const norm = (v: string) =>
    v
      .toLowerCase()
      .replace(/\(.*?\)/g, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  const title = norm(pageTitle)
  if (!title) return -1
  const exact = columns.findIndex((c) => norm(c.name) === title)
  if (exact !== -1) return exact
  const contained = columns.findIndex((c) => {
    const n = norm(c.name)
    return n.length > 2 && (title.includes(n) || n.includes(title))
  })
  return contained
}

/** Group cards by sub-brand, keeping order, for the index pages. */
export function groupByBrand<T extends { brand: Brand }>(items: T[]): Record<Brand, T[]> {
  const groups: Record<Brand, T[]> = { kesh: [], derma: [], both: [] }
  for (const item of items) groups[item.brand].push(item)
  return groups
}
