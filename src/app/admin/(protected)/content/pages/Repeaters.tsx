'use client'
import { useId, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/components/ui/cn'

/*
 * Small list editors for the structured page body: add, remove and reorder rows. They are fully
 * controlled; the parent serialises the whole body to one hidden JSON input.
 */

const control =
  'w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-subtle focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none'

function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items
  const next = items.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function RowTools({ index, count, onMove, onRemove, label }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void; label: string }) {
  const btn = 'flex size-8 items-center justify-center rounded-full border border-line bg-white text-muted transition-colors hover:border-green-700 hover:text-green-900 disabled:pointer-events-none disabled:opacity-40'
  return (
    <div className="flex shrink-0 gap-1.5">
      <button type="button" className={btn} onClick={() => onMove(index - 1)} disabled={index === 0} aria-label={`Move ${label} ${index + 1} up`}>
        <ArrowUp className="size-3.5" aria-hidden />
      </button>
      <button type="button" className={btn} onClick={() => onMove(index + 1)} disabled={index === count - 1} aria-label={`Move ${label} ${index + 1} down`}>
        <ArrowDown className="size-3.5" aria-hidden />
      </button>
      <button type="button" className={cn(btn, 'hover:border-danger hover:text-danger')} onClick={onRemove} aria-label={`Remove ${label} ${index + 1}`}>
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </div>
  )
}

function AddButton({ onClick, children, disabled }: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong bg-white px-4 text-sm font-semibold text-green-800 hover:border-green-700 disabled:opacity-50"
    >
      <Plus className="size-4" aria-hidden />
      {children}
    </button>
  )
}

export function FieldShell({ label, hint, children, error }: { label: ReactNode; hint?: ReactNode; children: ReactNode; error?: string }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      {hint && <p className="-mt-1 text-xs text-muted">{hint}</p>}
      {children}
      {error && <p className="text-xs text-danger">{error}</p>}
    </fieldset>
  )
}

/** A list of strings: one textarea (paragraphs) or input (bullets) per row. */
export function StringList({
  label,
  hint,
  value,
  onChange,
  multiline = false,
  itemLabel = 'item',
  addLabel = 'Add item',
  max = 24,
  error,
}: {
  label: ReactNode
  hint?: ReactNode
  value: string[]
  onChange: (next: string[]) => void
  multiline?: boolean
  itemLabel?: string
  addLabel?: string
  max?: number
  error?: string
}) {
  const id = useId()
  return (
    <FieldShell label={label} hint={hint} error={error}>
      {value.length > 0 && (
        <ol className="space-y-2">
          {value.map((item, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-2.5 w-5 shrink-0 text-right text-xs font-semibold text-subtle tabular-nums">{i + 1}</span>
              {multiline ? (
                <textarea
                  id={`${id}-${i}`}
                  aria-label={`${itemLabel} ${i + 1}`}
                  className={cn(control, 'min-h-24')}
                  rows={Math.min(12, Math.max(3, Math.ceil(item.length / 75)))}
                  value={item}
                  onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
                />
              ) : (
                <input
                  id={`${id}-${i}`}
                  aria-label={`${itemLabel} ${i + 1}`}
                  className={cn(control, 'h-10')}
                  value={item}
                  onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
                />
              )}
              <div className="pt-1">
                <RowTools index={i} count={value.length} label={itemLabel} onMove={(to) => onChange(move(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <AddButton onClick={() => onChange([...value, ''])} disabled={value.length >= max}>
        {addLabel}
      </AddButton>
    </FieldShell>
  )
}

/** A list of two-field rows, e.g. steps {title, text} or FAQs {q, a}. */
export function PairList<A extends string, B extends string>({
  label,
  hint,
  value,
  onChange,
  keys,
  labels,
  itemLabel = 'item',
  addLabel = 'Add',
  max = 20,
  error,
}: {
  label: ReactNode
  hint?: ReactNode
  value: Record<A | B, string>[]
  onChange: (next: Record<A | B, string>[]) => void
  keys: [A, B]
  labels: [string, string]
  itemLabel?: string
  addLabel?: string
  max?: number
  error?: string
}) {
  const [a, b] = keys
  const blank = { [a]: '', [b]: '' } as Record<A | B, string>
  const set = (i: number, k: A | B, v: string) => onChange(value.map((row, j) => (j === i ? { ...row, [k]: v } : row)))
  return (
    <FieldShell label={label} hint={hint} error={error}>
      {value.length > 0 && (
        <ol className="space-y-3">
          {value.map((row, i) => (
            <li key={i} className="rounded-xl border border-line bg-ivory/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold tracking-wide text-muted uppercase">
                  {itemLabel} {i + 1}
                </span>
                <RowTools index={i} count={value.length} label={itemLabel} onMove={(to) => onChange(move(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
              </div>
              <div className="space-y-2">
                <input aria-label={`${itemLabel} ${i + 1}: ${labels[0]}`} placeholder={labels[0]} className={cn(control, 'h-10 font-medium')} value={row[a] ?? ''} onChange={(e) => set(i, a, e.target.value)} />
                <textarea aria-label={`${itemLabel} ${i + 1}: ${labels[1]}`} placeholder={labels[1]} className={cn(control, 'min-h-20')} rows={Math.min(10, Math.max(2, Math.ceil((row[b] ?? '').length / 85)))} value={row[b] ?? ''} onChange={(e) => set(i, b, e.target.value)} />
              </div>
            </li>
          ))}
        </ol>
      )}
      <AddButton onClick={() => onChange([...value, blank])} disabled={value.length >= max}>
        {addLabel}
      </AddButton>
    </FieldShell>
  )
}

export type ComparisonValue = { title: string; intro?: string; columns: { name: string; points: string[] }[] }

/** Look-alike comparison: a title, an intro and 2–4 named columns of points. */
export function ComparisonEditor({ value, onChange, error }: { value: ComparisonValue | undefined; onChange: (next: ComparisonValue | undefined) => void; error?: string }) {
  if (!value) {
    return (
      <FieldShell label="Look-alike comparison" hint="Optional. Side-by-side cards that help patients tell similar conditions apart." error={error}>
        <AddButton onClick={() => onChange({ title: '', intro: '', columns: [{ name: '', points: [''] }, { name: '', points: [''] }] })}>Add a comparison</AddButton>
      </FieldShell>
    )
  }
  const setCol = (i: number, col: ComparisonValue['columns'][number]) => onChange({ ...value, columns: value.columns.map((c, j) => (j === i ? col : c)) })
  return (
    <FieldShell label="Look-alike comparison" hint="2–4 columns. Name the column after the condition this page is about to highlight it as “This page”." error={error}>
      <div className="space-y-3 rounded-xl border border-line bg-ivory/60 p-4">
        <input aria-label="Comparison title" placeholder="Title, e.g. Acne, rosacea or folliculitis?" className={cn(control, 'h-10 font-medium')} value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
        <textarea aria-label="Comparison intro" placeholder="Short introduction (optional)" className={cn(control, 'min-h-16')} rows={2} value={value.intro ?? ''} onChange={(e) => onChange({ ...value, intro: e.target.value })} />
        <ol className="space-y-3">
          {value.columns.map((col, i) => (
            <li key={i} className="rounded-xl border border-line bg-white p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold tracking-wide text-muted uppercase">Column {i + 1}</span>
                <RowTools
                  index={i}
                  count={value.columns.length}
                  label="column"
                  onMove={(to) => onChange({ ...value, columns: move(value.columns, i, to) })}
                  onRemove={() => onChange({ ...value, columns: value.columns.filter((_, j) => j !== i) })}
                />
              </div>
              <input aria-label={`Column ${i + 1} name`} placeholder="Condition name" className={cn(control, 'mb-3 h-10 font-medium')} value={col.name} onChange={(e) => setCol(i, { ...col, name: e.target.value })} />
              <StringList label={<span className="text-xs">Key points</span>} value={col.points} onChange={(points) => setCol(i, { ...col, points })} itemLabel="point" addLabel="Add point" max={10} />
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <AddButton onClick={() => onChange({ ...value, columns: [...value.columns, { name: '', points: [''] }] })} disabled={value.columns.length >= 4}>
            Add column
          </AddButton>
          <button type="button" onClick={() => onChange(undefined)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-danger hover:bg-danger-50">
            <Trash2 className="size-4" aria-hidden />
            Remove comparison
          </button>
        </div>
      </div>
    </FieldShell>
  )
}
