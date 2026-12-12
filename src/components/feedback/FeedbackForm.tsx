'use client'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight, Phone, Send } from 'lucide-react'
import { format } from '@/i18n/translate'
import { submitFeedback, type FeedbackState } from '@/lib/actions/feedback'
import { Turnstile } from '@/components/forms/Turnstile'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'
import { FEEDBACK_LIMITS } from './feedback-input'

export type FeedbackFormLabels = {
  visitRef: string
  ratingLegend: string
  ratingWords: Record<'1' | '2' | '3' | '4' | '5', string>
  ratingOption: string
  comment: string
  commentHint: string
  displayName: string
  displayNameHint: string
  city: string
  consent: string
  consentHint: string
  submit: string
  sending: string
  privacy: string
  thanksTitle: string
  thanksBody: string
  thanksPublish: string
  thanksPrivate: string
  thanksSorry: string
  thanksFollowUp: string
  thanksContact: string
  googleInvite: string
  googleCta: string
  backHome: string
}

const STAR = 'M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9z'
const RATINGS = [1, 2, 3, 4, 5] as const

const control =
  'w-full rounded-2xl border border-line-strong bg-white px-4 py-3 text-[1rem] text-ink placeholder:text-subtle transition-colors focus:border-green-700 focus:ring-2 focus:ring-green-700/15 focus:outline-none aria-[invalid=true]:border-danger'

function Submit({ labels }: { labels: FeedbackFormLabels }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex h-13 shrink-0 items-center justify-center gap-2 rounded-full bg-green-700 px-8 whitespace-nowrap text-base font-semibold text-white shadow-soft transition-colors hover:bg-green-800 disabled:opacity-60"
    >
      <Send aria-hidden className="size-4" />
      {pending ? labels.sending : labels.submit}
    </button>
  )
}

/** Accessible 1–5 star rating: a native radio group (arrow keys work), drawn as stars. */
function StarInput({
  value,
  onChange,
  labels,
  error,
}: {
  value: number
  onChange: (v: number) => void
  labels: FeedbackFormLabels
  error?: string
}) {
  const [hover, setHover] = useState(0)
  const errorId = useId()
  const shown = hover || value
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="mb-3 text-[0.95rem] font-semibold text-ink">
        {labels.ratingLegend} <span className="text-danger" aria-hidden>*</span>
      </legend>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="-ml-1.5 flex" onMouseLeave={() => setHover(0)}>
          {RATINGS.map((n) => (
            <label key={n} className="cursor-pointer p-1.5" onMouseEnter={() => setHover(n)}>
              <input
                type="radio"
                name="rating"
                value={n}
                checked={value === n}
                onChange={() => onChange(n)}
                aria-label={format(labels.ratingOption, { count: n, word: labels.ratingWords[String(n) as '1'] })}
                className="peer sr-only"
              />
              <svg
                viewBox="0 0 20 20"
                aria-hidden
                className={cn(
                  'size-10 rounded-lg transition-transform duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold-600 motion-safe:hover:scale-110 sm:size-11',
                  shown >= n ? 'fill-gold-500' : 'fill-gold-100 stroke-gold-400',
                )}
                strokeWidth={0.8}
              >
                <path d={STAR} />
              </svg>
            </label>
          ))}
        </div>
        <span className="min-w-24 font-display text-2xl text-green-900" aria-hidden>
          {shown ? labels.ratingWords[String(shown) as '1'] : ''}
        </span>
      </div>
      {error && (
        <p id={errorId} className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}

function ThankYou({
  state,
  labels,
  homeHref,
  contact,
}: {
  state: NonNullable<FeedbackState['result']>
  labels: FeedbackFormLabels
  homeHref: string
  contact: { whatsappHref: string; whatsappLabel: string; callHref: string; callLabel: string }
}) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div role="status" className="text-center">
      <svg viewBox="0 0 48 48" aria-hidden className="mx-auto mb-6 size-14 fill-none stroke-gold-500" strokeWidth="1.5">
        <circle cx="24" cy="24" r="21" />
        <path d="m15.5 24.5 6 6 11-12" strokeLinecap="round" strokeLinejoin="round" className="stroke-green-700" strokeWidth="2" />
      </svg>
      <h2 ref={ref} tabIndex={-1} className="text-[2.2rem] leading-tight font-medium text-green-950 outline-none md:text-[2.6rem]">
        {labels.thanksTitle}
      </h2>
      <p className="mx-auto mt-4 max-w-md leading-relaxed text-muted">
        {labels.thanksBody} {state.publish ? labels.thanksPublish : labels.thanksPrivate}
      </p>

      {state.followUp && (
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-gold-200 bg-gold-50 px-6 py-5 text-left">
          <p className="font-semibold text-ink">{labels.thanksSorry}</p>
          <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted">
            {labels.thanksFollowUp} {labels.thanksContact}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={contact.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1fa855] px-4 text-sm font-semibold text-white"
            >
              <WhatsAppIcon size={16} /> {contact.whatsappLabel}
            </a>
            <a href={contact.callHref} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink">
              <Phone aria-hidden className="size-4" /> {contact.callLabel}
            </a>
          </div>
        </div>
      )}

      {state.googleReviewUrl && (
        <div className="mx-auto mt-8 max-w-md border-t border-line pt-8">
          <p className="leading-relaxed text-ink/85">{labels.googleInvite}</p>
          <a
            href={state.googleReviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-full border-[1.5px] border-ink px-6 font-semibold text-ink transition-colors hover:bg-ink hover:text-white"
          >
            {labels.googleCta}
            <ArrowRight aria-hidden className="size-4" />
          </a>
        </div>
      )}

      <p className="mt-10">
        <a href={homeHref} className="text-sm font-semibold text-green-800 underline decoration-gold-400 underline-offset-4 hover:text-green-950">
          {labels.backHome}
        </a>
      </p>
    </div>
  )
}

/**
 * Post-visit feedback form. Fields are controlled so nothing typed is lost when validation fails
 * (React resets uncontrolled forms after an action).
 */
export function FeedbackForm({
  locale,
  appointmentRef,
  labels,
  turnstileSiteKey,
  homeHref,
  contact,
}: {
  locale: 'en' | 'hi'
  appointmentRef: string | null
  labels: FeedbackFormLabels
  turnstileSiteKey: string | null
  homeHref: string
  contact: { whatsappHref: string; whatsappLabel: string; callHref: string; callLabel: string }
}) {
  const [state, action] = useActionState<FeedbackState, FormData>(submitFeedback, {})
  const [rating, setRating] = useState(0)
  const [body, setBody] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [city, setCity] = useState('')
  const [consent, setConsent] = useState(false)
  const alertRef = useRef<HTMLParagraphElement>(null)
  const fe = state.fieldErrors ?? {}

  useEffect(() => {
    if (state.at && !state.ok) alertRef.current?.focus()
  }, [state.at, state.ok])

  if (state.ok && state.result) {
    return <ThankYou state={state.result} labels={labels} homeHref={homeHref} contact={contact} />
  }

  return (
    <form action={action} className="space-y-8" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {appointmentRef && <input type="hidden" name="ref" value={appointmentRef} />}
      {/* Honeypot for bots; hidden from people and assistive technology. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {appointmentRef && (
        <p className="inline-flex rounded-full border border-line bg-cream px-3.5 py-1 text-xs font-semibold tracking-wide text-muted [&:lang(hi)]:tracking-normal">
          {format(labels.visitRef, { ref: appointmentRef })}
        </p>
      )}

      <StarInput value={rating} onChange={setRating} labels={labels} error={fe.rating} />

      <div>
        <label htmlFor="fb-body" className="mb-2 block text-[0.95rem] font-semibold text-ink">
          {labels.comment}
        </label>
        <textarea
          id="fb-body"
          name="body"
          rows={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={FEEDBACK_LIMITS.body}
          aria-invalid={fe.body ? true : undefined}
          aria-describedby="fb-body-hint"
          lang={locale}
          className={cn(control, 'min-h-36 resize-y leading-relaxed')}
        />
        <p id="fb-body-hint" className={cn('mt-2 text-sm', fe.body ? 'text-danger' : 'text-muted')}>
          {fe.body ?? labels.commentHint}
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="fb-name" className="mb-2 block text-[0.95rem] font-semibold text-ink">
            {labels.displayName} <span className="text-danger" aria-hidden>*</span>
          </label>
          <input
            id="fb-name"
            name="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={FEEDBACK_LIMITS.displayName}
            autoComplete="given-name"
            required
            aria-required
            aria-invalid={fe.displayName ? true : undefined}
            aria-describedby="fb-name-hint"
            className={cn(control, 'h-12')}
          />
          <p id="fb-name-hint" className={cn('mt-2 text-sm', fe.displayName ? 'text-danger' : 'text-muted')}>
            {fe.displayName ?? labels.displayNameHint}
          </p>
        </div>
        <div>
          <label htmlFor="fb-city" className="mb-2 block text-[0.95rem] font-semibold text-ink">
            {labels.city}
          </label>
          <input
            id="fb-city"
            name="city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            maxLength={FEEDBACK_LIMITS.city}
            autoComplete="address-level2"
            aria-invalid={fe.city ? true : undefined}
            aria-describedby={fe.city ? 'fb-city-error' : undefined}
            className={cn(control, 'h-12')}
          />
          {fe.city && (
            <p id="fb-city-error" className="mt-2 text-sm text-danger">
              {fe.city}
            </p>
          )}
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl border border-line bg-cream/60 p-4 sm:p-5">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          aria-describedby="fb-consent-hint"
          className="mt-0.5 size-5 shrink-0 accent-green-700"
        />
        <span>
          <span className="block font-semibold text-ink">{labels.consent}</span>
          <span id="fb-consent-hint" className="mt-1 block text-sm leading-relaxed text-muted">
            {labels.consentHint}
          </span>
        </span>
      </label>

      {turnstileSiteKey && <Turnstile siteKey={turnstileSiteKey} name="cf-turnstile-response" action="feedback" language={locale} resetKey={state.at} />}

      {state.error && (
        <p ref={alertRef} tabIndex={-1} role="alert" className="rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3 text-sm text-danger outline-none">
          {state.error}
        </p>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Submit labels={labels} />
        <p className="max-w-sm text-xs leading-relaxed text-muted sm:text-right">
          {labels.privacy}
        </p>
      </div>
    </form>
  )
}
