'use client'
import { useActionState, type ReactNode } from 'react'
import { FormNotice } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import { cn } from '@/components/ui/cn'

/**
 * Generic admin server-action form: shows the success/error notice and an optional submit.
 * Put several <SubmitButton name="op" value="..."> inside `children` for multi-action forms.
 */
export function ActionForm({
  action,
  children,
  submit,
  pendingLabel,
  variant = 'primary',
  confirm,
  className,
  noticeFirst = true,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  children?: ReactNode
  submit?: string
  pendingLabel?: string
  variant?: 'primary' | 'outline' | 'danger' | 'light'
  confirm?: string
  className?: string
  noticeFirst?: boolean
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  return (
    <form action={formAction} className={cn('space-y-3', className)}>
      {noticeFirst && <FormNotice state={state} />}
      {children}
      {submit && (
        <SubmitButton variant={variant} pendingLabel={pendingLabel} confirm={confirm}>
          {submit}
        </SubmitButton>
      )}
      {!noticeFirst && <FormNotice state={state} />}
    </form>
  )
}

/** Auto-submitting <select> for GET filter forms (falls back to the Apply button without JS). */
export function AutoSubmitSelect(props: React.ComponentProps<'select'>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />
}
