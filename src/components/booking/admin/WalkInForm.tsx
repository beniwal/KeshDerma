'use client'
import { useActionState, useState } from 'react'
import { Field, FormNotice, Input, Textarea, Checkbox, Select } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import { cn } from '@/components/ui/cn'

export type SlotOption = { start: string; label: string; part: string }

/** Front-desk booking form: patient, time chip, source and options. Posts to createWalkIn. */
export function WalkInForm({
  action,
  service,
  mode,
  slots,
  defaults,
  enquiry,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  service: string
  mode: string
  slots: SlotOption[]
  defaults: { phone: string; name: string; email: string; locale: 'en' | 'hi'; source: 'walk_in' | 'phone' }
  enquiry: string
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [source, setSource] = useState(defaults.source)
  const [start, setStart] = useState('')
  const fe = state.fieldErrors ?? {}
  const parts = [...new Set(slots.map((s) => s.part))]

  return (
    <form action={formAction} className="space-y-5">
      <FormNotice state={state} />
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="enquiry" value={enquiry} />

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">
          Time <span className="text-danger">*</span>
        </legend>
        {slots.length === 0 ? (
          <p className="rounded-xl bg-cream px-3 py-2 text-sm text-muted">No free times on this date. Pick another date above.</p>
        ) : (
          <div className="space-y-3">
            {parts.map((p) => (
              <div key={p}>
                <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{p}</p>
                <div className="flex flex-wrap gap-2">
                  {slots
                    .filter((s) => s.part === p)
                    .map((s) => (
                      <label
                        key={s.start}
                        className={cn(
                          'cursor-pointer rounded-full border px-3.5 py-2 text-sm font-semibold tabular-nums transition-colors',
                          start === s.start ? 'border-green-800 bg-green-800 text-white' : 'border-line-strong bg-white hover:border-green-700',
                        )}
                      >
                        <input type="radio" name="start" value={s.start} className="sr-only" onChange={() => setStart(s.start)} required />
                        {s.label}
                      </label>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {fe.start && <p className="mt-1 text-xs text-danger">{fe.start}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Mobile number" name="phone" required error={fe.phone}>
          <Input name="phone" type="tel" inputMode="tel" defaultValue={defaults.phone} required invalid={Boolean(fe.phone)} placeholder="98765 43210" />
        </Field>
        <Field label="Patient name" name="name" required error={fe.name}>
          <Input name="name" defaultValue={defaults.name} required invalid={Boolean(fe.name)} />
        </Field>
        <Field label="Email" name="email" error={fe.email} hint="Optional — for a calendar invite">
          <Input name="email" type="email" defaultValue={defaults.email} invalid={Boolean(fe.email)} />
        </Field>
        <Field label="Message language" name="locale">
          <Select name="locale" defaultValue={defaults.locale}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </Select>
        </Field>
      </div>
      <Field label="Concern" name="concern">
        <Textarea name="concern" rows={2} placeholder="Optional" />
      </Field>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Booked by</legend>
        <div className="flex gap-2">
          {(
            [
              ['walk_in', 'Walk-in'],
              ['phone', 'Phone call'],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className={cn('cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold', source === v ? 'border-green-800 bg-green-50 text-green-900' : 'border-line-strong bg-white')}>
              <input type="radio" name="source" value={v} checked={source === v} onChange={() => setSource(v)} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2 rounded-xl border border-line bg-ivory/60 p-3">
        <p className="text-sm text-muted">Payment: pay later (send a payment link).</p>
        <Checkbox key={`arr-${source}`} name="arrived" defaultChecked={source === 'walk_in'} label="Patient is here — mark arrived" />
        <Checkbox key={`ntf-${source}`} name="notify" defaultChecked={source === 'phone'} label="Send WhatsApp confirmation with the reschedule/cancel link" />
      </div>

      <SubmitButton pendingLabel="Booking…" className="h-11 px-6">
        Create booking
      </SubmitButton>
    </form>
  )
}
