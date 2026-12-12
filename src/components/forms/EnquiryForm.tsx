'use client'
import { startTransition, useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, ChevronDown, Lock, PhoneCall, Send } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import { submitEnquiry, type EnquiryState } from '@/lib/actions/enquiry'
import { cn } from '@/components/ui/cn'
import { Button } from '@/components/ui/Button'
import type { EnquiryField } from './enquiry-schema'
import { ENQUIRY_CONCERNS, ENQUIRY_LIMITS, ENQUIRY_TIMES } from './enquiry-schema'
import type { EnquiryLabels } from './labels'
import { Turnstile } from './Turnstile'

const control =
  'w-full rounded-xl border border-line-strong bg-white px-4 text-[1rem] text-ink placeholder:text-subtle transition-[border-color,box-shadow] focus:border-green-700 focus:ring-4 focus:ring-green-700/10 focus:outline-none aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/10'

/**
 * "Request a call back" form: name, mobile, concern, preferred time, optional message and consent.
 * Works before hydration (native form post to the server action); once hydrated it submits in a
 * transition so the typed values are kept when validation fails.
 */
export function EnquiryForm({
  locale,
  source,
  labels,
  defaultConcern,
  variant = 'callback',
  title,
  lead,
  showHeading = true,
  className,
  turnstileSiteKey,
}: {
  locale: Locale
  /** Page path without the locale, e.g. "/contact". */
  source: string
  labels: EnquiryLabels
  defaultConcern?: (typeof ENQUIRY_CONCERNS)[number]
  /** "callback" (quick form) or "message" (contact page: message field opened, different button). */
  variant?: 'callback' | 'message'
  title?: string
  lead?: string
  showHeading?: boolean
  className?: string
  /** From getTurnstileSiteKey(); null when spam protection is off. */
  turnstileSiteKey: string | null
}) {
  const [state, formAction, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, {})
  const [dismissedAt, setDismissedAt] = useState<number | undefined>(undefined)
  const formRef = useRef<HTMLFormElement>(null)
  const uid = useId()
  const id = (name: string) => `${uid}-${name}`
  const err = (name: EnquiryField) => state.fieldErrors?.[name]

  // Move focus to the first invalid field after a failed submission.
  useEffect(() => {
    if (!state.at || state.ok || !state.fieldErrors) return
    const first = (['name', 'phone', 'concern', 'preferredTime', 'message', 'consent'] as EnquiryField[]).find((f) => state.fieldErrors?.[f])
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }, [state])

  const showSuccess = state.ok && state.at !== dismissedAt

  return (
    <div className={cn('relative', className)}>
      {showHeading && (
        <div className="mb-6">
          <h2 className="text-[1.9rem] leading-tight font-medium text-green-950 md:text-[2.15rem]">{title ?? labels.title}</h2>
          <p className="mt-2 leading-relaxed text-muted">{lead ?? labels.lead}</p>
        </div>
      )}

      {showSuccess ? (
        <div role="status" className="rounded-2xl border border-green-200 bg-green-50 px-6 py-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-white text-green-700 shadow-soft">
            <CheckCircle2 aria-hidden className="size-7" strokeWidth={1.6} />
          </span>
          <p className="mt-4 font-display text-2xl font-medium text-green-950">{labels.successTitle}</p>
          <p className="mx-auto mt-2 max-w-sm leading-relaxed text-ink/80">{state.message}</p>
          <button
            type="button"
            onClick={() => setDismissedAt(state.at)}
            className="mt-5 text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950"
          >
            {labels.another}
          </button>
        </div>
      ) : (
        <form
          ref={formRef}
          action={formAction}
          onSubmit={(e) => {
            // Submit in a transition (instead of the native action) so React does not reset the form.
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            startTransition(() => formAction(fd))
          }}
          noValidate
          className="space-y-5"
          aria-describedby={state.error ? id('form-error') : undefined}
        >
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="source" value={source} />
          {/* Honeypot for bots: hidden from people and assistive technology. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor={id('website')}>{labels.honeypot}</label>
            <input id={id('website')} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Row label={labels.name} htmlFor={id('name')} error={err('name')} errorId={id('name-error')}>
              <input
                id={id('name')}
                name="name"
                type="text"
                autoComplete="name"
                required
                maxLength={ENQUIRY_LIMITS.name}
                placeholder={labels.namePlaceholder}
                aria-invalid={err('name') ? true : undefined}
                aria-describedby={err('name') ? id('name-error') : undefined}
                className={cn(control, 'h-12')}
              />
            </Row>
            <Row
              label={labels.phone}
              htmlFor={id('phone')}
              error={err('phone')}
              errorId={id('phone-error')}
              hint={labels.phoneHint}
              hintId={id('phone-hint')}
            >
              <div className="relative">
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[0.95rem] font-medium text-muted">
                  +91
                </span>
                <input
                  id={id('phone')}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  required
                  maxLength={18}
                  placeholder={labels.phonePlaceholder}
                  aria-invalid={err('phone') ? true : undefined}
                  aria-describedby={err('phone') ? id('phone-error') : id('phone-hint')}
                  className={cn(control, 'h-12 pl-[3.4rem] tabular-nums')}
                />
              </div>
            </Row>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Row label={labels.concern} htmlFor={id('concern')} error={err('concern')} errorId={id('concern-error')}>
              <SelectBox
                id={id('concern')}
                name="concern"
                defaultValue={defaultConcern ?? ''}
                invalid={Boolean(err('concern'))}
                describedBy={err('concern') ? id('concern-error') : undefined}
              >
                <option value="" disabled>
                  {labels.selectPlaceholder}
                </option>
                {ENQUIRY_CONCERNS.map((c) => (
                  <option key={c} value={c}>
                    {labels.concernOptions[c]}
                  </option>
                ))}
              </SelectBox>
            </Row>
            <Row label={labels.preferredTime} htmlFor={id('preferredTime')} error={err('preferredTime')} errorId={id('preferredTime-error')}>
              <SelectBox
                id={id('preferredTime')}
                name="preferredTime"
                defaultValue="anytime"
                invalid={Boolean(err('preferredTime'))}
                describedBy={err('preferredTime') ? id('preferredTime-error') : undefined}
              >
                {ENQUIRY_TIMES.map((tm) => (
                  <option key={tm} value={tm}>
                    {labels.times[tm]}
                  </option>
                ))}
              </SelectBox>
            </Row>
          </div>

          <Row label={labels.message} htmlFor={id('message')} error={err('message')} errorId={id('message-error')}>
            <textarea
              id={id('message')}
              name="message"
              rows={variant === 'message' ? 4 : 3}
              maxLength={ENQUIRY_LIMITS.message}
              placeholder={labels.messagePlaceholder}
              aria-invalid={err('message') ? true : undefined}
              aria-describedby={err('message') ? id('message-error') : undefined}
              className={cn(control, 'min-h-24 resize-y py-3 leading-relaxed')}
            />
          </Row>

          <div>
            <label htmlFor={id('consent')} className="flex cursor-pointer items-start gap-3">
              <input
                id={id('consent')}
                type="checkbox"
                name="consent"
                required
                aria-invalid={err('consent') ? true : undefined}
                aria-describedby={err('consent') ? id('consent-error') : undefined}
                className="mt-1 size-[18px] shrink-0 cursor-pointer accent-green-700"
              />
              <span className="text-[0.9rem] leading-relaxed text-ink/80">
                {labels.consent}{' '}
                <a
                  href={href(locale, '/privacy')}
                  target="_blank"
                  rel="noopener"
                  className="font-semibold text-green-800 underline decoration-gold-400 underline-offset-2 hover:text-green-950"
                >
                  {labels.privacyLink}
                  <span className="sr-only"> {labels.external}</span>
                </a>
              </span>
            </label>
            {err('consent') && (
              <p id={id('consent-error')} className="mt-1.5 pl-[30px] text-sm text-danger">
                {err('consent')}
              </p>
            )}
          </div>

          <Turnstile siteKey={turnstileSiteKey} action="enquiry" resetKey={state.at} language={locale} />

          {state.error && (
            <p id={id('form-error')} role="alert" className="rounded-xl border border-danger/25 bg-danger-50 px-4 py-3 text-sm text-danger">
              {state.error}
            </p>
          )}

          <div className="flex flex-col gap-4 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="submit"
              size="lg"
              disabled={pending}
              aria-disabled={pending}
              className="w-full sm:w-auto"
              icon={
                variant === 'message' ? <Send aria-hidden className="size-[18px]" /> : <PhoneCall aria-hidden className="size-[18px]" />
              }
            >
              {pending ? labels.sending : variant === 'message' ? labels.submitMessage : labels.submit}
            </Button>
            <p className="flex items-center gap-2 text-[0.8rem] text-muted">
              <Lock aria-hidden className="size-3.5 shrink-0 text-gold-700" />
              {labels.confidential}
            </p>
          </div>
        </form>
      )}
    </div>
  )
}

function Row({
  label,
  htmlFor,
  error,
  errorId,
  hint,
  hintId,
  children,
}: {
  label: string
  htmlFor: string
  error?: string
  errorId: string
  hint?: string
  hintId?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[0.9rem] font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[0.8rem] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function SelectBox({
  id,
  name,
  defaultValue,
  invalid,
  describedBy,
  children,
}: {
  id: string
  name: string
  defaultValue: string
  invalid: boolean
  describedBy?: string
  children: ReactNode
}) {
  return (
    <div className="relative">
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        required
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(control, 'h-12 cursor-pointer appearance-none pr-10')}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted" />
    </div>
  )
}
