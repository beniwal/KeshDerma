'use client'
import { useActionState, useEffect, useMemo, useState } from 'react'
import type { Locale } from '@/i18n/config'
import type { Json, Unit } from '@/lib/site-text/shape'
import { sameValue } from '@/lib/site-text/shape'
import { UnitInput } from '@/components/admin/site-text/fields'
import { SubmitButton } from '@/components/admin/client'
import { FormNotice } from '@/components/admin/ui'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

export type EditorUnit = { unit: Unit; label: string; itemLabel?: string; hint?: string }
export type LocaleValues = Record<Locale, Record<string, Json>>

/** Every string and list in one section, English and Hindi side by side. */
export function TextSectionForm({
  action,
  units,
  initial,
  originals,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  units: EditorUnit[]
  initial: LocaleValues
  originals: LocaleValues
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [values, setValues] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const dirty = useMemo(() => !sameValue(values, saved), [values, saved])

  // After a successful save, what is on screen is what is stored.
  const [seenAt, setSeenAt] = useState(state.at)
  if (state.at !== seenAt) {
    setSeenAt(state.at)
    if (state.ok) setSaved(values)
  }

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = (locale: Locale, key: string, value: Json) => setValues((v) => ({ ...v, [locale]: { ...v[locale], [key]: value } }))
  const errors = state.fieldErrors ?? {}

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="values" value={JSON.stringify(values)} />
      {units.map(({ unit, label, itemLabel, hint }) => (
        <section key={unit.key} id={unit.key} className="scroll-mt-24 rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-sm md:p-6">
          <div className="mb-4">
            <h2 className="text-[0.98rem] font-semibold text-ink">{label}</h2>
            {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
            {unit.placeholders.length > 0 && (
              <p className="mt-1 text-xs text-muted">
                Filled in automatically: {unit.placeholders.map((p) => <code key={p} className="mr-1 rounded bg-cream px-1 py-0.5 text-[0.72rem]">{`{${p}}`}</code>)}
              </p>
            )}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {(['en', 'hi'] as const).map((locale) => (
              <UnitInput
                key={locale}
                unit={unit}
                value={values[locale][unit.key]}
                original={originals[locale][unit.key]}
                onChange={(v) => set(locale, unit.key, v)}
                lang={locale}
                label={label}
                itemLabel={itemLabel}
                error={errors[`${locale}:${unit.key}`]}
              />
            ))}
          </div>
        </section>
      ))}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-4 border-t border-line bg-ivory/95 px-1 py-3 backdrop-blur">
        <SubmitButton>Save changes</SubmitButton>
        {dirty && <span className="text-sm text-gold-800">Unsaved changes</span>}
        <div className="min-w-60 flex-1">
          <FormNotice state={state} />
        </div>
      </div>
    </form>
  )
}
