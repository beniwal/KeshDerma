'use client'
import { useActionState, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { FormNotice, Field, Input, Select } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import { cn } from '@/components/ui/cn'

export type RuleRowData = { id: string | null; weekday: number; start: string; end: string; slot: number; active: boolean }

const DAYS = [
  [1, 'Monday'],
  [2, 'Tuesday'],
  [3, 'Wednesday'],
  [4, 'Thursday'],
  [5, 'Friday'],
  [6, 'Saturday'],
  [0, 'Sunday'],
] as const

let seq = 0
const key = () => `k${++seq}`

/**
 * Weekly sessions per weekday. Several sessions on one day model breaks (e.g. lunch).
 * Rows are added/removed client-side; the server diffs them against the saved rules.
 */
export function WeekEditor({ action, initial, readOnly }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; initial: RuleRowData[]; readOnly?: boolean }) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [rows, setRows] = useState(() => initial.map((r) => ({ ...r, key: key() })))
  const update = (k: string, patch: Partial<RuleRowData>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)))
  const fe = state.fieldErrors ?? {}
  let n = 0

  return (
    <form action={formAction} className="space-y-4">
      <FormNotice state={state} />
      <div className="divide-y divide-line rounded-xl border border-line">
        {DAYS.map(([wd, label]) => {
          const day = rows.filter((r) => r.weekday === wd).sort((a, b) => a.start.localeCompare(b.start))
          return (
            <div key={wd} className={cn('grid gap-3 p-3 sm:grid-cols-[7.5rem_1fr]', fe[`d${wd}`] && 'bg-danger-50')}>
              <div className="pt-2 text-sm font-semibold">
                {label}
                {day.length === 0 && <span className="block text-xs font-normal text-muted">Closed</span>}
              </div>
              <div className="space-y-2">
                {day.map((r) => {
                  const i = n++
                  return (
                    <div key={r.key} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name={`r${i}_weekday`} value={wd} />
                      <input type="hidden" name={`r${i}_id`} value={r.id ?? ''} />
                      <Input type="time" name={`r${i}_start`} value={r.start} onChange={(e) => update(r.key, { start: e.target.value })} className="h-10 w-[7.5rem]" required disabled={readOnly} aria-label={`${label} start`} />
                      <span className="text-muted">–</span>
                      <Input type="time" name={`r${i}_end`} value={r.end} onChange={(e) => update(r.key, { end: e.target.value })} className="h-10 w-[7.5rem]" required disabled={readOnly} aria-label={`${label} end`} />
                      <label className="flex items-center gap-1.5 text-xs text-muted">
                        every
                        <Input type="number" min={5} max={240} step={5} name={`r${i}_slot`} value={r.slot} onChange={(e) => update(r.key, { slot: Number(e.target.value) })} className="h-10 w-20" disabled={readOnly} aria-label={`${label} slot minutes`} />
                        min
                      </label>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" name={`r${i}_active`} checked={r.active} onChange={(e) => update(r.key, { active: e.target.checked })} className="size-4 accent-green-700" disabled={readOnly} />
                        Active
                      </label>
                      {!readOnly && (
                        <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${label} session`} className="rounded-full p-2 text-muted hover:bg-danger-50 hover:text-danger">
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      )}
                    </div>
                  )
                })}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const last = day[day.length - 1]
                      const start = last ? last.end : '10:00'
                      setRows((rs) => [...rs, { id: null, weekday: wd, start, end: last ? '20:00' : '13:30', slot: last?.slot ?? 20, active: true, key: key() }])
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3 py-1.5 text-xs font-semibold text-green-800 hover:border-green-700"
                  >
                    <Plus className="size-3.5" aria-hidden /> Add session
                  </button>
                )}
                {fe[`d${wd}`] && <p className="text-xs text-danger">{fe[`d${wd}`]}</p>}
              </div>
            </div>
          )
        })}
      </div>
      {!readOnly && <SubmitButton pendingLabel="Saving…">Save weekly hours</SubmitButton>}
    </form>
  )
}

/** Holiday / leave form: full day, date range or part of a day; whole clinic or one doctor. */
export function TimeOffForm({
  action,
  doctors,
  defaultDoctor,
  allowClinic,
  today,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>
  doctors: { id: string; name: string }[]
  defaultDoctor: string
  allowClinic: boolean
  today: string
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [kind, setKind] = useState<'day' | 'range' | 'part'>('day')
  const [scope, setScope] = useState<'clinic' | 'doctor'>(allowClinic ? 'clinic' : 'doctor')
  const fe = state.fieldErrors ?? {}
  const pill = (active: boolean) => cn('cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-semibold', active ? 'border-green-800 bg-green-50 text-green-900' : 'border-line-strong bg-white')
  return (
    <form action={formAction} className="space-y-4">
      <FormNotice state={state} />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Applies to">
        {allowClinic && (
          <label className={pill(scope === 'clinic')}>
            <input type="radio" name="scope" value="clinic" checked={scope === 'clinic'} onChange={() => setScope('clinic')} className="sr-only" /> Whole clinic (holiday)
          </label>
        )}
        <label className={pill(scope === 'doctor')}>
          <input type="radio" name="scope" value="doctor" checked={scope === 'doctor'} onChange={() => setScope('doctor')} className="sr-only" /> Doctor leave
        </label>
      </div>
      {scope === 'doctor' && doctors.length > 1 ? (
        <Field label="Doctor" name="doctor_id">
          <Select name="doctor_id" defaultValue={defaultDoctor}>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <input type="hidden" name="doctor_id" value={defaultDoctor} />
      )}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Length">
        {(
          [
            ['day', 'Full day'],
            ['range', 'Several days'],
            ['part', 'Part of a day'],
          ] as const
        ).map(([k, l]) => (
          <label key={k} className={pill(kind === k)}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" /> {l}
          </label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={kind === 'range' ? 'From' : 'Date'} name="from" error={fe.from} required>
          <Input type="date" name="from" min={today} required />
        </Field>
        {kind === 'range' && (
          <Field label="To (inclusive)" name="to" error={fe.to} required>
            <Input type="date" name="to" min={today} required />
          </Field>
        )}
        {kind === 'part' && (
          <>
            <Field label="From time" name="start_time" error={fe.start_time} required>
              <Input type="time" name="start_time" required />
            </Field>
            <Field label="To time" name="end_time" required>
              <Input type="time" name="end_time" required />
            </Field>
          </>
        )}
      </div>
      <Field label="Reason" name="reason" hint="Staff only. Patients just see the day as a holiday or the doctor away.">
        <Input name="reason" placeholder="e.g. Diwali, conference" maxLength={200} />
      </Field>
      <SubmitButton pendingLabel="Adding…">Add time off</SubmitButton>
    </form>
  )
}
