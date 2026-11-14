'use client'
import { startTransition, useActionState, useEffect, useRef } from 'react'
import { useFormStatus } from 'react-dom'
import { Check, Pencil, Plus, RefreshCw, Star, StarOff, Trash2, Undo2, X } from 'lucide-react'
import { Checkbox, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { Dialog, SubmitButton } from '@/components/admin/client'
import { cn } from '@/components/ui/cn'
import { initialActionState } from '@/lib/admin/action-state'
import { createTestimonial, moderateTestimonial, refreshGoogleReviews, updateTestimonial } from './actions'

export type TestimonialFormValues = {
  id: string
  patient_name: string
  display_name: string
  city: string | null
  rating: number | null
  body: string | null
  locale: string
  youtube_id: string | null
  condition_slug: string | null
  brand: string
  source: string
  publish_consent: boolean
}

type Option = { slug: string; title: string }

// ----------------------------------------------------------------------------- moderation buttons

function OpButton({
  op,
  children,
  tone = 'light',
  disabled,
  title,
  confirm,
}: {
  op: string
  children: React.ReactNode
  tone?: 'primary' | 'light' | 'danger'
  disabled?: boolean
  title?: string
  confirm?: string
}) {
  const { pending } = useFormStatus()
  const styles = {
    primary: 'bg-green-700 text-white hover:bg-green-800',
    light: 'border border-line-strong bg-white text-ink hover:border-green-700',
    danger: 'border border-danger/30 bg-white text-danger hover:bg-danger-50',
  }[tone]
  return (
    <button
      type="submit"
      name="op"
      value={op}
      disabled={disabled || pending}
      title={title}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
      className={cn('inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45', styles)}
    >
      {children}
    </button>
  )
}

/** Approve / reject / feature / delete for one queue item. Approve is disabled without publish consent. */
export function ModerationButtons({
  id,
  status,
  featured,
  consent,
}: {
  id: string
  status: 'pending' | 'approved' | 'rejected'
  featured: boolean
  consent: boolean
}) {
  const [state, action] = useActionState(moderateTestimonial, initialActionState)
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-2">
        {status !== 'approved' && (
          <OpButton op="approve" tone="primary" disabled={!consent} title={consent ? undefined : 'The patient did not agree to publication.'}>
            <Check aria-hidden className="size-3.5" /> Approve
          </OpButton>
        )}
        {status === 'approved' &&
          (featured ? (
            <OpButton op="unfeature">
              <StarOff aria-hidden className="size-3.5" /> Unfeature
            </OpButton>
          ) : (
            <OpButton op="feature">
              <Star aria-hidden className="size-3.5" /> Feature on home
            </OpButton>
          ))}
        {status !== 'rejected' && (
          <OpButton op="reject">
            <X aria-hidden className="size-3.5" /> {status === 'approved' ? 'Unpublish' : 'Reject'}
          </OpButton>
        )}
        {status === 'rejected' && (
          <OpButton op="pending">
            <Undo2 aria-hidden className="size-3.5" /> Back to pending
          </OpButton>
        )}
        <OpButton op="delete" tone="danger" confirm="Delete this testimonial permanently?">
          <Trash2 aria-hidden className="size-3.5" /> Delete
        </OpButton>
      </div>
      {state.error && (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      )}
    </form>
  )
}

// ----------------------------------------------------------------------------- create / edit

/**
 * Testimonial editor. `initial` switches it to edit mode. The add form requires the publish-consent
 * attestation; the edit form records any consent change separately in the audit log.
 */
export function TestimonialForm({
  initial,
  conditions,
  onDone,
}: {
  initial?: TestimonialFormValues
  conditions: Option[]
  onDone?: () => void
}) {
  const editing = Boolean(initial)
  const [state, action, pending] = useActionState(editing ? updateTestimonial : createTestimonial, initialActionState)
  const formRef = useRef<HTMLFormElement>(null)
  const fe = state.fieldErrors ?? {}

  useEffect(() => {
    if (!state.ok || !state.at) return
    if (!editing) formRef.current?.reset()
    const t = setTimeout(() => onDone?.(), 700)
    return () => clearTimeout(t)
  }, [state.ok, state.at, editing, onDone])

  const youtube = initial?.youtube_id ? `https://www.youtube.com/watch?v=${initial.youtube_id}` : ''

  return (
    <form
      ref={formRef}
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        // Submit manually so React does not reset the fields when validation fails.
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        startTransition(() => action(fd))
      }}
    >
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {editing ? (
          <Field label="Patient (staff only)" name="patient_name_ro">
            <Input name="patient_name_ro" defaultValue={initial!.patient_name} disabled />
          </Field>
        ) : (
          <Field label="Patient name (staff only)" name="patient_name" error={fe.patient_name} hint="Never shown on the website." required>
            <Input name="patient_name" required maxLength={120} invalid={Boolean(fe.patient_name)} />
          </Field>
        )}
        <Field label="Display name" name="display_name" error={fe.display_name} hint="First name and initial, e.g. “Asha K.”" required>
          <Input name="display_name" defaultValue={initial?.display_name ?? ''} required maxLength={60} invalid={Boolean(fe.display_name)} />
        </Field>
        <Field label="City" name="city" error={fe.city}>
          <Input name="city" defaultValue={initial?.city ?? ''} maxLength={60} />
        </Field>
        <Field label="Rating" name="rating" error={fe.rating}>
          <Select name="rating" defaultValue={initial?.rating ? String(initial.rating) : editing ? '' : '5'}>
            <option value="">No rating</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {'★'.repeat(n)} ({n})
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="Testimonial text" name="body" error={fe.body} hint={editing ? 'Fix typos only. Do not change what the patient said.' : 'In the patient’s own words.'}>
        <Textarea name="body" rows={5} defaultValue={initial?.body ?? ''} maxLength={2000} invalid={Boolean(fe.body)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Language" name="locale">
          <Select name="locale" defaultValue={initial?.locale ?? 'en'}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </Select>
        </Field>
        <Field label="Care line" name="brand">
          <Select name="brand" defaultValue={initial?.brand ?? 'both'}>
            <option value="both">Hair & skin</option>
            <option value="kesh">Kesh (hair)</option>
            <option value="derma">Derma (skin)</option>
          </Select>
        </Field>
        <Field label="Condition" name="condition_slug" error={fe.condition_slug}>
          <Select name="condition_slug" defaultValue={initial?.condition_slug ?? ''}>
            <option value="">None</option>
            {conditions.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="YouTube video (optional)" name="youtube" error={fe.youtube} hint="Paste the video link. Only the video id is stored; it plays from youtube-nocookie.com.">
        <Input name="youtube" defaultValue={youtube} placeholder="https://youtu.be/…" invalid={Boolean(fe.youtube)} />
      </Field>

      <div className="rounded-xl border border-gold-200 bg-gold-50 p-4">
        {editing ? (
          <Checkbox
            name="consent"
            defaultChecked={initial!.publish_consent}
            label="The patient agreed to publish this on the website"
            hint={
              initial!.source === 'feedback_form'
                ? 'Set by the patient on the feedback form. Change it only if the patient told you otherwise; the change is recorded in the audit log.'
                : 'Unticking moves a published testimonial back to Pending. Changes are recorded in the audit log.'
            }
          />
        ) : (
          <Checkbox
            name="consent"
            required
            label="I confirm the patient agreed, in writing or on a recorded message, to publish this on the website"
            hint="Required. Your name is recorded with this confirmation."
          />
        )}
        {fe.consent && <p className="mt-2 text-xs text-danger">{fe.consent}</p>}
      </div>

      {!editing && <Checkbox name="approve" label="Publish now" hint="Leave unticked to review it in Pending first." />}

      <FormNotice state={state} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? 'Saving…' : editing ? 'Save changes' : 'Add testimonial'}
      </button>
    </form>
  )
}

export function AddTestimonialDialog({ conditions }: { conditions: Option[] }) {
  return (
    <Dialog
      wide
      title="Add a testimonial"
      triggerClassName="border-green-700! bg-green-700! text-white! hover:bg-green-800!"
      trigger={
        <>
          <Plus aria-hidden className="size-4" /> Add testimonial
        </>
      }
    >
      {(close) => <TestimonialForm conditions={conditions} onDone={close} />}
    </Dialog>
  )
}

export function EditTestimonialDialog({ initial, conditions }: { initial: TestimonialFormValues; conditions: Option[] }) {
  return (
    <Dialog
      wide
      title={`Edit testimonial from ${initial.display_name}`}
      triggerClassName="h-9 px-3.5 text-xs"
      trigger={
        <>
          <Pencil aria-hidden className="size-3.5" /> Edit
        </>
      }
    >
      {(close) => <TestimonialForm initial={initial} conditions={conditions} onDone={close} />}
    </Dialog>
  )
}

// ----------------------------------------------------------------------------- Google refresh

export function RefreshReviewsButton({ disabled }: { disabled?: boolean }) {
  const [state, action] = useActionState(refreshGoogleReviews, initialActionState)
  return (
    <form action={action} className="space-y-3">
      <SubmitButton pendingLabel="Refreshing…" className={disabled ? 'opacity-60' : undefined}>
        <RefreshCw aria-hidden className="size-4" /> Refresh now
      </SubmitButton>
      <FormNotice state={state} />
    </form>
  )
}
