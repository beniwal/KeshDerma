'use client'
import { startTransition, useActionState, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Check, FileText, ImagePlus, Lock, Trash2, Upload } from 'lucide-react'
import { Checkbox, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { Dialog } from '@/components/admin/client'
import { cn } from '@/components/ui/cn'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import { createCase, deleteCase, saveConsent, setPublished, updateCaseDetails, withdrawConsent } from './actions'

type Option = { slug: string; title: string }

const primary =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-green-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50'
const light =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-green-700 disabled:cursor-not-allowed disabled:opacity-50'
const danger =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-danger/30 bg-white px-4 text-sm font-semibold text-danger transition-colors hover:bg-danger-50 disabled:cursor-not-allowed disabled:opacity-50'

/** Submit through a transition so React does not reset the form fields when validation fails. */
function useManualSubmit(action: (fd: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(() => action(fd))
  }
}

// ----------------------------------------------------------------------------- details

export type CaseDetails = {
  id: string
  brand: string
  condition_slug: string | null
  title_en: string
  title_hi: string
  summary_en: string
  summary_hi: string
  duration_weeks: number | null
  sort: number
}

export function CaseDetailsForm({ initial, conditions }: { initial?: CaseDetails; conditions: Option[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(initial ? updateCaseDetails : createCase, initialActionState)
  const onSubmit = useManualSubmit(action)
  const fe = state.fieldErrors ?? {}
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Care line" name="brand" required>
          <Select name="brand" defaultValue={initial?.brand ?? 'kesh'}>
            <option value="kesh">Kesh (hair)</option>
            <option value="derma">Derma (skin)</option>
            <option value="both">Hair & skin</option>
          </Select>
        </Field>
        <Field label="Condition" name="condition_slug" error={fe.condition_slug} hint="Links the case to the condition page.">
          <Select name="condition_slug" defaultValue={initial?.condition_slug ?? ''}>
            <option value="">None</option>
            {conditions.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title (English)" name="title_en" error={fe.title_en} required hint="Describe the case, e.g. “Hair fall, 6 months of care”. No promises.">
          <Input name="title_en" defaultValue={initial?.title_en ?? ''} maxLength={140} invalid={Boolean(fe.title_en)} />
        </Field>
        <Field label="Title (Hindi)" name="title_hi" error={fe.title_hi}>
          <Input name="title_hi" lang="hi" defaultValue={initial?.title_hi ?? ''} maxLength={140} />
        </Field>
        <Field label="Summary (English)" name="summary_en" error={fe.summary_en}>
          <Textarea name="summary_en" rows={3} defaultValue={initial?.summary_en ?? ''} maxLength={1000} />
        </Field>
        <Field label="Summary (Hindi)" name="summary_hi" error={fe.summary_hi}>
          <Textarea name="summary_hi" lang="hi" rows={3} defaultValue={initial?.summary_hi ?? ''} maxLength={1000} />
        </Field>
        <Field label="Duration (weeks)" name="duration_weeks" error={fe.duration_weeks}>
          <Input name="duration_weeks" type="number" min={1} max={520} inputMode="numeric" defaultValue={initial?.duration_weeks ?? ''} />
        </Field>
        <Field label="Sort order" name="sort" error={fe.sort} hint="Lower numbers appear first.">
          <Input name="sort" type="number" inputMode="numeric" defaultValue={initial?.sort ?? 0} />
        </Field>
      </div>
      <FormNotice state={state} />
      <button type="submit" disabled={pending} className={primary}>
        {pending ? 'Saving…' : initial ? 'Save details' : 'Create case'}
      </button>
    </form>
  )
}

// ----------------------------------------------------------------------------- uploads

export function UploadSlot({
  caseId,
  kind,
  label,
  hint,
  previewUrl,
  documentUrl,
  hasFile,
  lockedReason,
}: {
  caseId: string
  kind: 'before' | 'after' | 'consent'
  label: string
  hint?: string
  previewUrl?: string | null
  documentUrl?: string | null
  hasFile: boolean
  lockedReason?: string | null
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isDoc = kind === 'consent'
  const inputId = `upload-${kind}`

  async function upload(file: File) {
    setError(null)
    if (file.size > 10 * 1024 * 1024) {
      setError('Files must be smaller than 10 MB.')
      return
    }
    setBusy(true)
    try {
      const fd = new FormData()
      fd.set('kind', kind)
      fd.set('file', file)
      const res = await fetch(`/admin/results/${caseId}/upload`, { method: 'POST', body: fd })
      const body = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) setError(body.error ?? `Upload failed (${res.status}).`)
      else router.refresh()
    } catch {
      setError('Upload failed. Check your connection and try again.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-semibold text-ink">
          {label}
        </label>
        {hasFile ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-800">
            <Check aria-hidden className="size-3.5" /> Uploaded
          </span>
        ) : (
          <span className="text-xs text-muted">Not uploaded</span>
        )}
      </div>

      {!isDoc && (
        <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-line bg-cream">
          {previewUrl ? (
            // Signed, short-lived URL to a private object: not something next/image should cache.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt={`${label} (private)`} className="size-full object-cover" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-subtle">
              <ImagePlus aria-hidden className="size-8 stroke-[1.25]" />
              <span className="text-xs">No photo yet</span>
            </div>
          )}
        </div>
      )}
      {isDoc && hasFile && documentUrl && (
        <a href={documentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-green-800 hover:underline">
          <FileText aria-hidden className="size-4" /> View signed consent form
        </a>
      )}

      {lockedReason ? (
        <p className="flex items-start gap-1.5 text-xs text-muted">
          <Lock aria-hidden className="mt-0.5 size-3 shrink-0" /> {lockedReason}
        </p>
      ) : (
        <div>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept={isDoc ? 'application/pdf,image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,image/avif'}
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void upload(f)
            }}
          />
          <button type="button" className={light} disabled={busy} onClick={() => input.current?.click()}>
            <Upload aria-hidden className="size-4" />
            {busy ? 'Uploading…' : hasFile ? 'Replace' : 'Upload'}
          </button>
          {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------- consent

export function ConsentForm({
  caseId,
  initial,
  locked,
  today,
}: {
  caseId: string
  initial: { consent_on_file: boolean; consent_date: string | null; consent_scope: string[] }
  locked: boolean
  today: string
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveConsent, initialActionState)
  const onSubmit = useManualSubmit(action)
  const fe = state.fieldErrors ?? {}
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="id" value={caseId} />
      <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
        <Checkbox
          name="consent_on_file"
          defaultChecked={initial.consent_on_file}
          label="Signed consent form is on file"
          hint="The patient signed the clinic's photo consent form for this case."
        />
        <Field label="Date signed" name="consent_date" error={fe.consent_date}>
          <Input name="consent_date" type="date" max={today} defaultValue={initial.consent_date ?? ''} className="max-w-52" invalid={Boolean(fe.consent_date)} />
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">The patient agreed to use on</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Checkbox name="consent_scope" value="website" defaultChecked={initial.consent_scope.includes('website')} label="This website" />
            <Checkbox name="consent_scope" value="social" defaultChecked={initial.consent_scope.includes('social')} label="Social media" />
          </div>
        </fieldset>
      </fieldset>
      <FormNotice state={state} />
      {!locked && (
        <button type="submit" disabled={pending} className={light}>
          {pending ? 'Saving…' : 'Save consent details'}
        </button>
      )}
    </form>
  )
}

// ----------------------------------------------------------------------------- publish

export function PublishSwitch({ caseId, published, missing }: { caseId: string; published: boolean; missing: string[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setPublished, initialActionState)
  const blocked = !published && missing.length > 0
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="to" value={published ? 'off' : 'on'} />
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id="publish-label" className="font-semibold text-ink">
            Show on the website
          </p>
          <p className="text-xs text-muted">{published ? 'Visible on /results and the home and condition pages.' : 'Private: only staff can see this case.'}</p>
        </div>
        <button
          type="submit"
          role="switch"
          aria-checked={published}
          aria-labelledby="publish-label"
          aria-describedby={blocked ? 'publish-missing' : undefined}
          disabled={blocked || pending}
          className={cn(
            'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed',
            published ? 'border-green-700 bg-green-700' : 'border-line-strong bg-cream',
            blocked && 'opacity-50',
          )}
        >
          <span className={cn('inline-block size-6 rounded-full bg-white shadow-soft transition-transform motion-reduce:transition-none', published ? 'translate-x-7' : 'translate-x-1')} />
        </button>
      </div>
      {blocked && (
        <div id="publish-missing" className="rounded-xl border border-gold-200 bg-gold-50 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gold-800">
            <AlertTriangle aria-hidden className="size-4" /> Publishing is disabled until consent is complete
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink/85">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {pending && <p className="text-sm text-muted">{published ? 'Unpublishing…' : 'Publishing…'}</p>}
      <FormNotice state={state} />
    </form>
  )
}

export function WithdrawConsentButton({ caseId, published }: { caseId: string; published: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(withdrawConsent, initialActionState)
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={caseId} />
      <button
        type="submit"
        disabled={pending}
        className={danger}
        onClick={(e) => {
          const msg = published
            ? 'Record that the patient withdrew consent? The case is unpublished immediately and its public photos are deleted.'
            : 'Record that the patient withdrew consent? The case will be locked and can never be published.'
          if (!window.confirm(msg)) e.preventDefault()
        }}
      >
        {pending ? 'Recording…' : 'Withdraw consent'}
      </button>
      <FormNotice state={state} />
    </form>
  )
}

export function DeleteCaseDialog({ caseId }: { caseId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(deleteCase, initialActionState)
  return (
    <Dialog
      title="Delete this case"
      triggerClassName="border-danger/30! text-danger! hover:bg-danger-50!"
      trigger={
        <>
          <Trash2 aria-hidden className="size-4" /> Delete case
        </>
      }
    >
      <form action={action} className="space-y-4">
        <input type="hidden" name="id" value={caseId} />
        <p className="text-sm text-muted">
          This deletes the case, its public and private photos and the signed consent form. It cannot be undone. Keep a copy of the consent form
          elsewhere if your records policy requires it.
        </p>
        <Field label="Type DELETE to confirm" name="confirm" error={state.fieldErrors?.confirm}>
          <Input name="confirm" autoComplete="off" />
        </Field>
        <FormNotice state={state} />
        <button type="submit" disabled={pending} className={danger}>
          {pending ? 'Deleting…' : 'Delete permanently'}
        </button>
      </form>
    </Dialog>
  )
}
