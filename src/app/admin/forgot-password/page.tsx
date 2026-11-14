'use client'
import Link from 'next/link'
import { useActionState } from 'react'
import { requestPasswordReset } from '../auth-actions'
import { AuthCard } from '@/components/admin/AuthCard'
import { Field, FormNotice, Input } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordReset, initialActionState)
  return (
    <AuthCard title="Reset your password" subtitle="We will email you a link to choose a new password.">
      <form action={action} className="space-y-4">
        <Field label="Email" name="email">
          <Input name="email" type="email" autoComplete="username" required />
        </Field>
        <FormNotice state={state} />
        <SubmitButton pendingLabel="Sending…" className="h-11 w-full">
          Send reset link
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link href="/admin/login" className="text-green-800 underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  )
}
