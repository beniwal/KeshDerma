'use client'
import { useActionState } from 'react'
import { setPassword } from '../auth-actions'
import { AuthCard } from '@/components/admin/AuthCard'
import { Field, FormNotice, Input } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export default function SetPasswordPage() {
  const [state, action] = useActionState(setPassword, initialActionState)
  return (
    <AuthCard title="Choose a password" subtitle="At least 10 characters, with a letter and a number.">
      <form action={action} className="space-y-4">
        <Field label="New password" name="password" error={state.fieldErrors?.password}>
          <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
        </Field>
        <Field label="Confirm password" name="confirm" error={state.fieldErrors?.confirm}>
          <Input name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <FormNotice state={state} />
        <SubmitButton pendingLabel="Saving…" className="h-11 w-full">
          Save and continue
        </SubmitButton>
      </form>
    </AuthCard>
  )
}
