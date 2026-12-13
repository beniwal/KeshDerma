import 'server-only'
import type { Locale } from '@/i18n/config'
import { baseMessages } from '@/i18n/messages'
import { getAt, type Json, type Unit } from '@/lib/site-text/shape'
import { siteTextRows } from '@/lib/site-text/store'
import { unitLabel, type TextSection } from '@/lib/site-text/catalog'
import type { EditorUnit, LocaleValues } from './TextSectionForm'

const ITEM_LABELS: Record<string, string> = {
  faq: 'question',
  faqs: 'question',
  steps: 'step',
  points: 'point',
  sections: 'section',
  education: 'qualification',
  research: 'figure',
  awards: 'award',
  interests: 'interest',
  focus: 'area',
  philosophy: 'paragraph',
  paragraphs: 'paragraph',
  reasons: 'reason',
}

export function itemLabelFor(key: string): string {
  const parts = key.split('.')
  for (const part of parts.reverse()) if (ITEM_LABELS[part]) return ITEM_LABELS[part]
  return 'item'
}

/** Current and original values for a set of units, in both languages. */
export async function valuesFor(units: Unit[]): Promise<{ initial: LocaleValues; originals: LocaleValues; edited: Set<string> }> {
  const rows = await siteTextRows()
  const stored = new Map(rows.map((r) => [`${r.locale}:${r.key}`, r.value as Json]))
  const initial: LocaleValues = { en: {}, hi: {} }
  const originals: LocaleValues = { en: {}, hi: {} }
  const edited = new Set<string>()
  for (const unit of units) {
    for (const locale of ['en', 'hi'] as Locale[]) {
      const original = (getAt(baseMessages[locale], unit.key) ?? (unit.type === 'text' ? '' : [])) as Json
      const own = stored.get(`${locale}:${unit.key}`)
      originals[locale][unit.key] = original
      initial[locale][unit.key] = own ?? original
      if (own !== undefined) edited.add(unit.key)
    }
  }
  return { initial, originals, edited }
}

export function editorUnits(section: TextSection): EditorUnit[] {
  return section.units.map((unit) => ({ unit, label: unitLabel(unit, section.id), itemLabel: unit.type === 'list' ? itemLabelFor(unit.key) : undefined }))
}

/** Edited units per section id, for the index. */
export async function editedCounts(): Promise<Map<string, number>> {
  const keys = new Set((await siteTextRows()).map((r) => r.key))
  const counts = new Map<string, number>()
  for (const key of keys) {
    const [group, name] = key.split('.')
    const id = `${group}.${name}`
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

function flatText(v: unknown): string {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.map(flatText).join(' ')
  if (v && typeof v === 'object') return Object.values(v).map(flatText).join(' ')
  return ''
}

export type SearchHit = { section: TextSection; unit: Unit; label: string; snippet: string }

/** Units whose label, key or current text (either language) contains the query. */
export async function searchText(sections: readonly TextSection[], query: string, limit = 60): Promise<SearchHit[]> {
  const q = query.toLowerCase()
  const stored = new Map((await siteTextRows()).map((r) => [`${r.locale}:${r.key}`, r.value]))
  const hits: SearchHit[] = []
  for (const section of sections) {
    for (const unit of section.units) {
      const label = unitLabel(unit, section.id)
      const texts = (['en', 'hi'] as Locale[]).map((l) => flatText(stored.get(`${l}:${unit.key}`) ?? getAt(baseMessages[l], unit.key)))
      const hay = [label, unit.key, ...texts].join('\n').toLowerCase()
      if (!hay.includes(q)) continue
      const match = texts.find((t) => t.toLowerCase().includes(q)) ?? texts[0]
      const at = Math.max(0, match.toLowerCase().indexOf(q) - 40)
      hits.push({ section, unit, label, snippet: (at > 0 ? '…' : '') + match.slice(at, at + 140) + (match.length > at + 140 ? '…' : '') })
      if (hits.length >= limit) return hits
    }
  }
  return hits
}
