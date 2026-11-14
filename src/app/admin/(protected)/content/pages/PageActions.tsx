'use client'
import { useActionState, type ReactNode } from 'react'
import { FormNotice } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import { createHindiVersion, deletePage, markReviewed, setPublished } from './actions'

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>

/** One-button form bound to a server action, with inline feedback. */
function ActionForm({
  action,
  id,
  fields,
  label,
  pending,
  variant = 'light',
  confirm,
  className,
}: {
  action: Action
  id: string
  fields?: Record<string, string>
  label: ReactNode
  pending: string
  variant?: 'primary' | 'outline' | 'danger' | 'light'
  confirm?: string
  className?: string
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  return (
    <form action={formAction} className={className}>
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} pendingLabel={pending} confirm={confirm} className="w-full sm:w-auto">
        {label}
      </SubmitButton>
      {(state.error || state.message) && (
        <div className="mt-3">
          <FormNotice state={state} />
        </div>
      )}
    </form>
  )
}

export function PublishAction({ id, published }: { id: string; published: boolean }) {
  return published ? (
    <ActionForm action={setPublished} id={id} fields={{ publish: '0' }} label="Unpublish" pending="Unpublishing…" confirm="Hide this page from the website?" />
  ) : (
    <ActionForm action={setPublished} id={id} fields={{ publish: '1' }} label="Publish" pending="Publishing…" variant="primary" />
  )
}

export function ReviewAction({ id, needsReview, allowed }: { id: string; needsReview: boolean; allowed: boolean }) {
  if (!allowed) return <p className="text-xs text-muted">Only a doctor can sign off medical content. Saving changes as an editor sends the page back for review.</p>
  return needsReview ? (
    <ActionForm action={markReviewed} id={id} fields={{ reviewed: '1' }} label="Mark reviewed by doctor" pending="Saving…" variant="primary" />
  ) : (
    <ActionForm action={markReviewed} id={id} fields={{ reviewed: '0' }} label="Request another review" pending="Saving…" />
  )
}

export function TranslateAction({ id }: { id: string }) {
  return <ActionForm action={createHindiVersion} id={id} label="Create Hindi version" pending="Copying…" />
}

export function DeleteAction({ id, label }: { id: string; label: string }) {
  return <ActionForm action={deletePage} id={id} label="Delete this version" pending="Deleting…" variant="danger" confirm={`Delete “${label}”? This cannot be undone.`} />
}
