/**
 * Website text editing: what in the message files can be edited, how an edit is checked, and how
 * edits are laid over the files. Pure functions with no server imports, so the admin editor can
 * use them too.
 *
 * The unit of editing is a "unit": one string, or one whole list (so items can be added, removed
 * and reordered). Units are found by walking the English messages, which define the shape.
 */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/** How one field of a list item is edited. */
export type FieldKind =
  | 'text'
  /** A list of paragraphs or bullet points inside an item (legal page sections). */
  | 'lines'
  /** A short identifier used for icons and page anchors (lowercase letters, digits, dashes). */
  | 'id'
  /** Which line the item belongs to: KeshVeda (hair), DermaVeda (skin) or both. */
  | 'brand'
  /** A whole number, shown as a large figure. */
  | 'number'

export type ItemField = { name: string; kind: FieldKind }

export type TextUnit = { key: string; type: 'text'; placeholders: string[]; plural: boolean }
export type ListUnit = { key: string; type: 'list'; item: { type: 'string' } | { type: 'object'; fields: ItemField[] }; placeholders: string[] }
export type Unit = TextUnit | ListUnit

export const BRANDS = ['kesh', 'derma', 'both'] as const

const MAX_TEXT = 6000
const MAX_ITEMS = 60
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function placeholdersOf(value: unknown): string[] {
  const found = new Set<string>()
  const walk = (v: unknown) => {
    if (typeof v === 'string') for (const m of v.matchAll(/\{(\w+)\}/g)) found.add(m[1])
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(value)
  return [...found].sort()
}

function fieldKind(name: string, values: unknown[]): FieldKind {
  if (values.some(Array.isArray)) return 'lines'
  if (name === 'key') return 'id'
  if (name === 'brand') return 'brand'
  if (name === 'value' && values.length > 0 && values.every((v) => typeof v === 'string' && /^\d+$/.test(v))) return 'number'
  return 'text'
}

function listUnit(key: string, list: unknown[]): ListUnit {
  const placeholders = placeholdersOf(list)
  const objects = list.filter((v): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v))
  if (objects.length === 0) return { key, type: 'list', item: { type: 'string' }, placeholders }
  const names: string[] = []
  for (const o of objects) for (const k of Object.keys(o)) if (!names.includes(k)) names.push(k)
  const fields = names.map((name) => ({ name, kind: fieldKind(name, objects.map((o) => o[name]).filter((v) => v !== undefined)) }))
  return { key, type: 'list', item: { type: 'object', fields }, placeholders }
}

/** Every editable unit in a message tree, in file order. */
export function unitsOf(messages: unknown): Unit[] {
  const units: Unit[] = []
  const walk = (v: unknown, path: string[]) => {
    const key = path.join('.')
    if (typeof v === 'string') units.push({ key, type: 'text', placeholders: placeholdersOf(v), plural: v.includes('|') })
    else if (Array.isArray(v)) units.push(listUnit(key, v))
    else if (v && typeof v === 'object') for (const [k, child] of Object.entries(v)) walk(child, [...path, k])
  }
  walk(messages, [])
  return units
}

export function getAt(tree: unknown, key: string): unknown {
  let node = tree
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return node
}

/** A copy of `tree` with `key` set to `value`; only the objects along the path are copied. */
function setAt<T>(tree: T, parts: string[], value: unknown): T {
  if (parts.length === 0) return value as T
  const [head, ...rest] = parts
  const node = (tree ?? {}) as Record<string, unknown>
  return { ...node, [head]: setAt(node[head], rest, value) } as T
}

/**
 * Lays edits over the message files. Edits whose key no longer exists, or that no longer fit the
 * shape (after a code change), are skipped, so a stale edit can never break a page.
 */
export function applyOverrides<T>(base: T, units: Map<string, Unit>, overrides: Iterable<[string, unknown]>): T {
  let out = base
  for (const [key, value] of overrides) {
    const unit = units.get(key)
    if (!unit) continue
    const checked = checkValue(unit, value)
    if (!checked.ok) continue
    out = setAt(out, key.split('.'), checked.value)
  }
  return out
}

export type Checked = { ok: true; value: Json } | { ok: false; error: string }

function checkText(value: unknown, allowed: string[], what = 'Text', trim = true): Checked {
  if (typeof value !== 'string') return { ok: false, error: `${what} must be text.` }
  const normalised = value.replace(/\r\n/g, '\n')
  // Single strings keep their spacing (some rely on it, e.g. text set around a circle).
  const text = trim || !normalised.trim() ? normalised.trim() : normalised
  if (text.length > MAX_TEXT) return { ok: false, error: `${what} is too long (at most ${MAX_TEXT} characters).` }
  const unknown = placeholdersOf(text).filter((p) => !allowed.includes(p))
  if (unknown.length) {
    const hint = allowed.length ? ` Available: ${allowed.map((p) => `{${p}}`).join(', ')}.` : ' This text has no placeholders.'
    return { ok: false, error: `Unknown placeholder ${unknown.map((p) => `{${p}}`).join(', ')}.${hint}` }
  }
  return { ok: true, value: text }
}

function checkField(field: ItemField, value: unknown, allowed: string[], row: number): Checked {
  const where = `Item ${row + 1}, ${humanize(field.name).toLowerCase()}`
  switch (field.kind) {
    case 'lines': {
      if (!Array.isArray(value)) return { ok: false, error: `${where}: expected a list.` }
      const lines: string[] = []
      for (const line of value) {
        const c = checkText(line, allowed, where)
        if (!c.ok) return c
        if (c.value) lines.push(c.value as string)
      }
      return { ok: true, value: lines }
    }
    case 'id': {
      const c = checkText(value ?? '', [], where)
      if (!c.ok) return c
      if (c.value && !ID_RE.test(c.value as string)) return { ok: false, error: `${where}: use lowercase letters, digits and dashes only.` }
      return c
    }
    case 'brand':
      return (BRANDS as readonly unknown[]).includes(value) ? { ok: true, value: value as string } : { ok: false, error: `${where}: choose hair, skin or both.` }
    case 'number': {
      const c = checkText(value ?? '', [], where)
      if (!c.ok) return c
      if (!/^\d{1,9}$/.test(c.value as string)) return { ok: false, error: `${where}: enter a whole number.` }
      return c
    }
    default:
      return checkText(value ?? '', allowed, where)
  }
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/**
 * Checks and tidies one edited unit: list text is trimmed, empty list rows are dropped, identifiers
 * are filled in from the title. Placeholders such as {count} must be ones the original uses, and
 * only "one|other" plural text may contain a "|".
 */
export function checkValue(unit: Unit, value: unknown): Checked {
  if (unit.type === 'text') {
    const c = checkText(value, unit.placeholders, 'Text', false)
    if (!c.ok) return c
    const parts = (c.value as string).split('|').length
    if (parts > 2 || (!unit.plural && parts > 1)) {
      return {
        ok: false,
        error: unit.plural ? 'Use one “|” only, between the singular and the plural wording, e.g. “{count} day|{count} days”.' : 'This text cannot contain “|”.',
      }
    }
    return c
  }
  if (!Array.isArray(value)) return { ok: false, error: 'Expected a list.' }
  if (value.length > MAX_ITEMS) return { ok: false, error: `At most ${MAX_ITEMS} items.` }
  const out: Json[] = []
  const item = unit.item
  for (const [i, raw] of value.entries()) {
    if (item.type === 'string') {
      const c = checkText(raw, unit.placeholders, `Item ${i + 1}`)
      if (!c.ok) return c
      if (c.value) out.push(c.value)
      continue
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: `Item ${i + 1} is not in the expected form.` }
    const row: Record<string, Json> = {}
    for (const field of item.fields) {
      const c = checkField(field, (raw as Record<string, unknown>)[field.name], unit.placeholders, i)
      if (!c.ok) return c
      row[field.name] = c.value
    }
    const hasContent = item.fields.some((f) => (f.kind === 'text' || f.kind === 'lines' || f.kind === 'number') && (Array.isArray(row[f.name]) ? (row[f.name] as Json[]).length > 0 : row[f.name] !== ''))
    if (!hasContent) continue
    const idField = item.fields.find((f) => f.kind === 'id')
    if (idField && !row[idField.name]) {
      const titleField = item.fields.find((f) => f.kind === 'text')
      row[idField.name] = slugify(String(titleField ? row[titleField.name] : '')) || `item-${i + 1}`
    }
    out.push(row)
  }
  if (item.type === 'object') {
    const idField = item.fields.find((f) => f.kind === 'id')
    if (idField) {
      const ids = out.map((r) => (r as Record<string, Json>)[idField.name])
      const dup = ids.find((id, i) => ids.indexOf(id) !== i)
      if (dup) return { ok: false, error: `Two items share the identifier “${dup}”. Each needs its own.` }
    }
  }
  return { ok: true, value: out }
}

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** "philosophyQuote" → "Philosophy quote", "faq.items" → "Faq items". */
export function humanize(name: string): string {
  const words = name
    .replace(/\./g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
