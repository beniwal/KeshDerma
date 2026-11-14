'use client'
import { useActionState } from 'react'
import { signIn } from '../auth-actions'
import { Field, FormNotice, Input } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, initialActionState)
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" name="email">
        <Input name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Password" name="password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormNotice state={state} />
      <SubmitButton pendingLabel="Signing in…" className="h-11 w-full">
        Sign in
      </SubmitButton>
    </form>
  )
}
