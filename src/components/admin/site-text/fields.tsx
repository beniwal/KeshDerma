'use client'
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/components/ui/cn'
import { BRANDS, humanize, sameValue, type ItemField, type Json, type Unit } from '@/lib/site-text/shape'

/*
 * Editors for website text: one string, or one list (strings, or rows of named fields). Fully
 * controlled; the parent form serialises every value to one hidden JSON input.
 */

const control =
  'w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-subtle focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none aria-[invalid=true]:border-danger'

const BRAND_LABELS: Record<(typeof BRANDS)[number], string> = { kesh: 'Hair (KeshVeda)', derma: 'Skin (DermaVeda)', both: 'Hair and skin' }

const FIELD_LABELS: Record<string, string> = {
  q: 'Question',
  a: 'Answer',
  key: 'Identifier',
  what: 'What it is',
  why: 'Why it helps',
  body: 'Paragraphs',
  items: 'Bullet points',
  value: 'Number',
}

export function fieldLabel(name: string) {
  return FIELD_LABELS[name] ?? humanize(name)
}

function rowsFor(text: string, min = 1) {
  return Math.min(14, Math.max(min, Math.ceil(text.length / 70) + (text.match(/\n/g)?.length ?? 0)))
}

function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items
  const next = items.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

const toolBtn =
  'flex size-8 items-center justify-center rounded-full border border-line bg-white text-muted transition-colors hover:border-green-700 hover:text-green-900 disabled:pointer-events-none disabled:opacity-40'

function RowTools({ index, count, onMove, onRemove, label }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void; label: string }) {
  return (
    <div className="flex shrink-0 gap-1.5">
      <button type="button" className={toolBtn} onClick={() => onMove(index - 1)} disabled={index === 0} aria-label={`Move ${label} ${index + 1} up`}>
        <ArrowUp className="size-3.5" aria-hidden />
      </button>
      <button type="button" className={toolBtn} onClick={() => onMove(index + 1)} disabled={index === count - 1} aria-label={`Move ${label} ${index + 1} down`}>
        <ArrowDown className="size-3.5" aria-hidden />
      </button>
      <button type="button" className={cn(toolBtn, 'hover:border-danger hover:text-danger')} onClick={onRemove} aria-label={`Remove ${label} ${index + 1}`}>
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </div>
  )
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong bg-white px-4 text-sm font-semibold text-green-800 hover:border-green-700"
    >
      <Plus className="size-4" aria-hidden />
      {children}
    </button>
  )
}

/** One string. Long originals get a textarea. */
export function TextInput({
  value,
  onChange,
  original,
  lang,
  label,
  invalid,
  multiline,
}: {
  value: string
  onChange: (v: string) => void
  original: string
  lang: 'en' | 'hi'
  label: string
  invalid?: boolean
  multiline?: boolean
}) {
  const long = multiline ?? (original.length > 90 || original.includes('\n'))
  return long ? (
    <textarea
      aria-label={label}
      aria-invalid={invalid || undefined}
      lang={lang}
      className={cn(control, 'min-h-20')}
      rows={rowsFor(value || original, 2)}
      value={value}
      placeholder={original}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input aria-label={label} aria-invalid={invalid || undefined} lang={lang} className={cn(control, 'h-11')} value={value} placeholder={original} onChange={(e) => onChange(e.target.value)} />
  )
}

/** A list of strings, one input per row. */
export function LinesInput({ value, onChange, lang, label, multiline, itemLabel = 'line' }: { value: string[]; onChange: (v: string[]) => void; lang: 'en' | 'hi'; label: string; multiline?: boolean; itemLabel?: string }) {
  const long = multiline ?? value.some((v) => v.length > 70)
  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="mt-3 w-5 shrink-0 text-right text-xs font-semibold text-subtle tabular-nums">{i + 1}</span>
          {long ? (
            <textarea
              aria-label={`${label}, ${itemLabel} ${i + 1}`}
              lang={lang}
              className={cn(control, 'min-h-16')}
              rows={rowsFor(item, 2)}
              value={item}
              onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
            />
          ) : (
            <input
              aria-label={`${label}, ${itemLabel} ${i + 1}`}
              lang={lang}
              className={cn(control, 'h-10')}
              value={item}
              onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
            />
          )}
          <div className="pt-1">
            <RowTools index={i} count={value.length} label={itemLabel} onMove={(to) => onChange(move(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
        </div>
      ))}
      <AddButton onClick={() => onChange([...value, ''])}>Add {itemLabel}</AddButton>
    </div>
  )
}

type Row = Record<string, Json>

function blankRow(fields: ItemField[]): Row {
  return Object.fromEntries(fields.map((f) => [f.name, f.kind === 'lines' ? [] : f.kind === 'brand' ? 'both' : '']))
}

function FieldInput({ field, value, onChange, lang, label }: { field: ItemField; value: Json | undefined; onChange: (v: Json) => void; lang: 'en' | 'hi'; label: string }) {
  switch (field.kind) {
    case 'lines':
      return <LinesInput value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} lang={lang} label={label} multiline={field.name === 'body'} itemLabel={field.name === 'body' ? 'paragraph' : 'point'} />
    case 'brand':
      return (
        <select aria-label={label} className={cn(control, 'h-10 py-0')} value={String(value ?? 'both')} onChange={(e) => onChange(e.target.value)}>
          {BRANDS.map((b) => (
            <option key={b} value={b}>
              {BRAND_LABELS[b]}
            </option>
          ))}
        </select>
      )
    case 'id':
      return <input aria-label={label} className={cn(control, 'h-10 font-mono text-sm')} value={String(value ?? '')} placeholder="Filled in from the title" onChange={(e) => onChange(e.target.value.toLowerCase())} />
    case 'number':
      return <input aria-label={label} inputMode="numeric" className={cn(control, 'h-10 w-32')} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    default: {
      const text = String(value ?? '')
      const long = text.length > 70 || ['text', 'a', 'detail', 'what', 'why', 'label'].includes(field.name)
      return long ? (
        <textarea aria-label={label} lang={lang} className={cn(control, 'min-h-16')} rows={rowsFor(text, 2)} value={text} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input aria-label={label} lang={lang} className={cn(control, 'h-10', field.name === 'title' || field.name === 'q' ? 'font-medium' : '')} value={text} onChange={(e) => onChange(e.target.value)} />
      )
    }
  }
}

/** A list of rows with named fields, e.g. FAQs {q, a} or education {degree, place, detail}. */
export function RowsInput({ fields, value, onChange, lang, label, itemLabel = 'item' }: { fields: ItemField[]; value: Row[]; onChange: (v: Row[]) => void; lang: 'en' | 'hi'; label: string; itemLabel?: string }) {
  const set = (i: number, name: string, v: Json) => onChange(value.map((row, j) => (j === i ? { ...row, [name]: v } : row)))
  return (
    <div className="space-y-3">
      {value.map((row, i) => (
        <div key={i} className="rounded-xl border border-line bg-ivory/60 p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wide text-muted uppercase">
              {itemLabel} {i + 1}
            </span>
            <RowTools index={i} count={value.length} label={itemLabel} onMove={(to) => onChange(move(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
          <div className="space-y-2.5">
            {fields.map((f) => (
              <div key={f.name} className="space-y-1">
                <p className="text-xs font-medium text-muted">{fieldLabel(f.name)}</p>
                <FieldInput field={f} value={row[f.name]} onChange={(v) => set(i, f.name, v)} lang={lang} label={`${label}, ${itemLabel} ${i + 1}: ${fieldLabel(f.name)}`} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <AddButton onClick={() => onChange([...value, blankRow(fields)])}>Add {itemLabel}</AddButton>
    </div>
  )
}

/** Editor for any unit, with an "Edited" marker and a reset back to the shipped text. */
export function UnitInput({
  unit,
  value,
  original,
  onChange,
  lang,
  label,
  error,
  itemLabel,
}: {
  unit: Unit
  value: Json
  original: Json
  onChange: (v: Json) => void
  lang: 'en' | 'hi'
  label: string
  error?: string
  itemLabel?: string
}) {
  const edited = unit.type === 'text' ? value !== '' && value !== original : !sameValue(value, original)
  const reset = () => onChange(original)
  return (
    <div className="space-y-2">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">{lang === 'en' ? 'English' : 'Hindi'}</span>
        {edited && (
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-gold-50 px-2 py-0.5 text-[0.7rem] font-semibold text-gold-800">Edited</span>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-green-800"
              title="Go back to the original text"
            >
              <RotateCcw className="size-3" aria-hidden /> Original
            </button>
          </span>
        )}
      </div>
      {unit.type === 'text' ? (
        <TextInput value={typeof value === 'string' ? value : ''} original={String(original ?? '')} onChange={onChange} lang={lang} label={`${label} (${lang === 'en' ? 'English' : 'Hindi'})`} invalid={!!error} />
      ) : unit.item.type === 'string' ? (
        <LinesInput value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} lang={lang} label={`${label} (${lang === 'en' ? 'English' : 'Hindi'})`} itemLabel={itemLabel} />
      ) : (
        <RowsInput fields={unit.item.fields} value={Array.isArray(value) ? (value as Row[]) : []} onChange={onChange} lang={lang} label={`${label} (${lang === 'en' ? 'English' : 'Hindi'})`} itemLabel={itemLabel} />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}
