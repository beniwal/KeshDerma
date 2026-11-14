'use client'
import { useActionState, type ReactNode } from 'react'
import type { ManageFormState } from '@/lib/booking/form-types'
import { PendingButton } from './actions-ui'

/**
 * Small server-action form for the patient manage page (reschedule confirm, cancel).
 * Works without JavaScript; with it, shows a pending label and inline errors.
 */
export function ManageForm({
  action,
  children,
  submit,
  pending,
  errors,
  variant = 'primary',
  hidden,
}: {
  action: (prev: ManageFormState, fd: FormData) => Promise<ManageFormState>
  children?: ReactNode
  submit: string
  pending: string
  errors: Record<string, string>
  variant?: 'primary' | 'danger'
  hidden?: Record<string, string>
}) {
  const [state, formAction] = useActionState(action, {} as ManageFormState)
  return (
    <form action={formAction} className="space-y-4">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      {state.error && (
        <p role="alert" className="rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3 text-sm font-medium text-danger">
          {errors[state.error] ?? errors.generic}
        </p>
      )}
      <PendingButton pending={pending} variant={variant === 'danger' ? 'danger' : 'primary'} className="w-full sm:w-auto">
        {submit}
      </PendingButton>
    </form>
  )
}
