/**
 * Pure helpers for blog content: slugs, Tiptap JSON sanitising, heading anchors, table of contents,
 * plain-text extraction and reading time. No server or DOM dependencies (unit tested directly).
 */
import { ALLOWED_MARKS, ALLOWED_NODES, CALLOUT_TONES } from './extensions'

export type JSONMark = { type: string; attrs?: Record<string, unknown> }
export type JSONNode = {
  type: string
  attrs?: Record<string, unknown>
  content?: JSONNode[]
  marks?: JSONMark[]
  text?: string
}
export type TocItem = { id: string; text: string; level: 2 | 3 }
export type Faq = { q: string; a: string }

// ----------------------------------------------------------------------------- slugs

/** Same pattern as the database check constraint on blog_posts.slug / blog_categories.slug. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Slugs that collide with fixed routes under /blog. */
export const RESERVED_SLUGS = ['search', 'category', 'page', 'feed', 'rss', 'opengraph-image'] as const

/** "Hair Fall in Monsoon: An Ayurvedic Guide" -> "hair-fall-in-monsoon-an-ayurvedic-guide". */
export function slugify(input: string, maxLength = 80): string {
  const base = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (base.length <= maxLength) return base
  const cut = base.slice(0, maxLength)
  const lastDash = cut.lastIndexOf('-')
  return (lastDash > maxLength / 2 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '')
}

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= 120 && SLUG_PATTERN.test(slug)
}

export function isReservedSlug(slug: string): boolean {
  return (RESERVED_SLUGS as readonly string[]).includes(slug)
}

// ----------------------------------------------------------------------------- URL checks

/** Links may be site-relative, in-page anchors, or http(s) / mailto / tel. */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== 'string') return false
  const h = href.trim()
  if (!h || /\s/.test(h)) return false
  if (h.startsWith('#')) return h.length > 1
  // Browsers read "/\host" like "//host": another site, not a page on this one.
  if (h.startsWith('/')) return !/^\/[/\\]/.test(h)
  return /^(https?:\/\/[^/]|mailto:|tel:)/i.test(h)
}

export function isSafeImageSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false
  const s = src.trim()
  if (!s || /\s/.test(s)) return false
  if (s.startsWith('/')) return !/^\/[/\\]/.test(s)
  return /^https?:\/\/[^/]/i.test(s)
}

function isExternal(href: string, siteOrigin?: string): boolean {
  if (!/^https?:\/\//i.test(href)) return false
  if (!siteOrigin) return true
  try {
    return new URL(href).origin !== new URL(siteOrigin).origin
  } catch {
    return true
  }
}

// ----------------------------------------------------------------------------- sanitising

const allowedNodes = new Set<string>(ALLOWED_NODES)
const allowedMarks = new Set<string>(ALLOWED_MARKS)

type Ctx = 'doc' | 'blockquote' | 'listItem' | 'callout'
type Opts = { siteOrigin?: string }

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function children(node: unknown): unknown[] {
  return isObj(node) && Array.isArray(node.content) ? node.content : []
}

function cleanMarks(marks: unknown, opts: Opts): JSONMark[] | undefined {
  if (!Array.isArray(marks)) return undefined
  const out: JSONMark[] = []
  const seen = new Set<string>()
  for (const m of marks) {
    if (!isObj(m) || typeof m.type !== 'string' || !allowedMarks.has(m.type) || seen.has(m.type)) continue
    if (m.type === 'link') {
      const href = isObj(m.attrs) ? m.attrs.href : undefined
      if (!isSafeHref(href)) continue
      const clean = href.trim()
      const external = isExternal(clean, opts.siteOrigin)
      out.push({
        type: 'link',
        attrs: { href: clean, target: external ? '_blank' : null, rel: external ? 'noopener noreferrer' : null },
      })
    } else {
      out.push({ type: m.type })
    }
    seen.add(m.type)
  }
  return out.length ? out : undefined
}

function cleanInline(nodes: unknown[], opts: Opts): JSONNode[] {
  const out: JSONNode[] = []
  for (const n of nodes) {
    if (!isObj(n) || typeof n.type !== 'string') continue
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || n.text.length === 0) continue
      const marks = cleanMarks(n.marks, opts)
      out.push(marks ? { type: 'text', text: n.text, marks } : { type: 'text', text: n.text })
    } else if (n.type === 'hardBreak') {
      out.push({ type: 'hardBreak' })
    } else if (n.type === 'image') {
      // Images are block-level only.
      continue
    } else {
      // Unknown inline nodes and misplaced blocks: keep their text, drop the wrapper.
      out.push(...cleanInline(children(n), opts))
    }
  }
  // Drop leading/trailing hard breaks.
  while (out[0]?.type === 'hardBreak') out.shift()
  while (out.at(-1)?.type === 'hardBreak') out.pop()
  return out
}

function paragraph(content: JSONNode[]): JSONNode {
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

function inlineText(nodes: JSONNode[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? ' ' : inlineText(n.content))).join('')
}

function cleanListItem(node: unknown, opts: Opts): JSONNode | null {
  const blocks = cleanBlocks(children(node), 'listItem', opts)
  if (!blocks.length) return null
  if (blocks[0].type !== 'paragraph') blocks.unshift({ type: 'paragraph' })
  return { type: 'listItem', content: blocks }
}

function cleanList(node: Record<string, unknown>, opts: Opts): JSONNode | null {
  const items: JSONNode[] = []
  for (const child of children(node)) {
    const item = isObj(child) && child.type === 'listItem' ? cleanListItem(child, opts) : cleanListItem({ content: [child] }, opts)
    if (item) items.push(item)
  }
  if (!items.length) return null
  if (node.type === 'orderedList') {
    const start = isObj(node.attrs) ? Number(node.attrs.start) : 1
    return Number.isInteger(start) && start > 1 ? { type: 'orderedList', attrs: { start }, content: items } : { type: 'orderedList', content: items }
  }
  return { type: 'bulletList', content: items }
}

function cleanBlocks(nodes: unknown[], ctx: Ctx, opts: Opts): JSONNode[] {
  const out: JSONNode[] = []
  let pending: unknown[] = []
  const flush = () => {
    if (!pending.length) return
    const inline = cleanInline(pending, opts)
    if (inline.length) out.push(paragraph(inline))
    pending = []
  }

  for (const n of nodes) {
    if (!isObj(n) || typeof n.type !== 'string') continue
    const type = n.type
    if (type === 'text' || type === 'hardBreak') {
      pending.push(n)
      continue
    }
    flush()

    if (!allowedNodes.has(type) || type === 'doc') {
      out.push(...cleanBlocks(children(n), ctx, opts))
      continue
    }

    switch (type) {
      case 'paragraph': {
        const inline = cleanInline(children(n), opts)
        if (inline.length) out.push(paragraph(inline))
        break
      }
      case 'heading': {
        const inline = cleanInline(children(n), opts)
        if (!inlineText(inline).trim()) break
        if (ctx !== 'doc') {
          out.push(paragraph(inline))
          break
        }
        const raw = isObj(n.attrs) ? Number(n.attrs.level) : 2
        const level = raw >= 3 ? 3 : 2
        out.push({ type: 'heading', attrs: { level, id: null }, content: inline })
        break
      }
      case 'bulletList':
      case 'orderedList': {
        const list = cleanList(n, opts)
        if (list) out.push(list)
        break
      }
      case 'listItem': {
        // A list item outside a list: keep its content.
        out.push(...cleanBlocks(children(n), ctx, opts))
        break
      }
      case 'blockquote': {
        if (ctx === 'callout') {
          out.push(...cleanBlocks(children(n), ctx, opts))
          break
        }
        const content = cleanBlocks(children(n), 'blockquote', opts)
        if (content.length) out.push({ type: 'blockquote', content })
        break
      }
      case 'callout': {
        if (ctx !== 'doc') {
          out.push(...cleanBlocks(children(n), ctx, opts))
          break
        }
        const tone = isObj(n.attrs) && (CALLOUT_TONES as readonly string[]).includes(String(n.attrs.tone)) ? String(n.attrs.tone) : 'note'
        const content = cleanBlocks(children(n), 'callout', opts)
        if (content.length) out.push({ type: 'callout', attrs: { tone }, content })
        break
      }
      case 'horizontalRule': {
        if (ctx === 'doc' || ctx === 'blockquote') out.push({ type: 'horizontalRule' })
        break
      }
      case 'image': {
        if (ctx === 'callout') break
        const attrs = isObj(n.attrs) ? n.attrs : {}
        if (!isSafeImageSrc(attrs.src)) break
        const alt = typeof attrs.alt === 'string' ? attrs.alt.trim().slice(0, 300) : ''
        const title = typeof attrs.title === 'string' && attrs.title.trim() ? attrs.title.trim().slice(0, 300) : null
        out.push({ type: 'image', attrs: { src: attrs.src.trim(), alt, title } })
        break
      }
    }
  }
  flush()
  return out
}

/**
 * Normalise untrusted Tiptap JSON to the blog schema: unknown nodes are unwrapped (their text is
 * kept), unknown marks and unsafe links/images are removed, headings are limited to H2/H3 and
 * only allowed at the top level, and container nodes always have valid content.
 */
export function sanitizeDoc(input: unknown, opts: Opts = {}): JSONNode {
  const content = cleanBlocks(children(input), 'doc', opts)
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

// ----------------------------------------------------------------------------- headings & TOC

const RESERVED_IDS = new Set(['main', 'top', 'content', 'faq', 'faqs', 'related', 'share', 'author', 'disclaimer', 'toc'])

/** Give every top-level heading a stable, unique id derived from its text. Returns a new doc. */
export function assignHeadingIds(doc: JSONNode): JSONNode {
  const used = new Set<string>()
  let index = 0
  const content = (doc.content ?? []).map((node) => {
    if (node.type !== 'heading') return node
    index += 1
    let base = slugify(inlineText(node.content), 60) || `section-${index}`
    if (RESERVED_IDS.has(base)) base = `${base}-section`
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    return { ...node, attrs: { ...node.attrs, id } }
  })
  return { ...doc, content }
}

/** Table of contents from top-level H2/H3 headings (call after assignHeadingIds). */
export function extractToc(doc: JSONNode): TocItem[] {
  return (doc.content ?? [])
    .filter((n) => n.type === 'heading' && typeof n.attrs?.id === 'string')
    .map((n) => ({
      id: String(n.attrs!.id),
      text: inlineText(n.content).replace(/\s+/g, ' ').trim(),
      level: n.attrs!.level === 3 ? 3 : 2,
    }))
}

// ----------------------------------------------------------------------------- text & reading time

/** Plain text for search and reading time: one line per block. */
export function docToText(doc: JSONNode): string {
  const lines: string[] = []
  const walk = (node: JSONNode) => {
    if (node.type === 'paragraph' || node.type === 'heading') {
      const t = inlineText(node.content).replace(/\s+/g, ' ').trim()
      if (t) lines.push(t)
      return
    }
    if (node.type === 'image') {
      return
    }
    for (const child of node.content ?? []) walk(child)
  }
  walk(doc)
  return lines.join('\n')
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
}

/** Minutes to read at ~200 words per minute (Hindi readers ~170), never less than one. */
export function readingMinutes(text: string, locale: 'en' | 'hi' = 'en'): number {
  const wpm = locale === 'hi' ? 170 : 200
  return Math.max(1, Math.ceil(countWords(text) / wpm))
}

/** First sentence(s) of the text, cut at a word boundary, for a default excerpt. */
export function excerptFromText(text: string, max = 180): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[,;:.\s]+$/, '')}…`
}

// ----------------------------------------------------------------------------- FAQs

export function cleanFaqs(input: unknown, max = 20): Faq[] {
  if (!Array.isArray(input)) return []
  return input
    .filter(isObj)
    .map((f) => ({ q: String(f.q ?? '').trim().slice(0, 300), a: String(f.a ?? '').trim().slice(0, 3000) }))
    .filter((f) => f.q && f.a)
    .slice(0, max)
}

export function parseToc(input: unknown): TocItem[] {
  if (!Array.isArray(input)) return []
  return input
    .filter(isObj)
    .filter((t) => typeof t.id === 'string' && typeof t.text === 'string')
    .map((t) => ({ id: String(t.id), text: String(t.text), level: t.level === 3 ? 3 : 2 }))
}
