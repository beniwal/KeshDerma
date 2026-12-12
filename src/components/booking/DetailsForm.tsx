'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight, Lock } from 'lucide-react'
import { IntakePhotos } from './IntakePhotos'
import { INTAKE } from '@/lib/booking/intake'
import { cn } from '@/components/ui/cn'
import { format } from '@/i18n/translate'
import type { BookingFormState } from '@/lib/booking/form-types'
import { Turnstile } from '@/components/forms/Turnstile'
import { WhatsAppIcon } from '@/components/ui/brand-icons'

type DetailsDict = {
  heading: string
  lead: string
  name: string
  namePlaceholder: string
  phone: string
  phoneHint: string
  email: string
  optional: string
  emailHint: string
  previousTreatment: string
  previousTreatmentPlaceholder: string
  previousTreatmentHint: string
  concern: string
  concernPlaceholder: string
  concernHint: string
  photos: string
  photosHint: string
  photosChosen: string
  photosPreparing: string
  photosSaved: string
  consent: string
  privacy: string
  secure: string
  continue: string
  saving: string
}

type ErrorsDict = Record<string, string>

export type DetailsFormProps = {
  action: (prev: BookingFormState, fd: FormData) => Promise<BookingFormState>
  /** Choices already made (service, mode, date, time), carried on to the next step. */
  carry: Record<string, string>
  /** The details given earlier, when the patient comes back to edit them. */
  saved?: { name: string; phone: string; email: string; previousTreatment: string; concern: string; photoCount: number; consent: boolean } | null
  t: DetailsDict
  errors: ErrorsDict
  privacyHref: string
  /** Shown with errors the patient can't fix themselves (busy, something went wrong). */
  whatsappHref: string
  turnstileSiteKey?: string | null
  locale: 'en' | 'hi'
}

export const input =
  'w-full rounded-2xl border border-line-strong bg-white px-4 text-[1rem] text-ink placeholder:text-subtle transition-[border-color,box-shadow] focus:border-green-700 focus:ring-4 focus:ring-green-700/10 focus:outline-none aria-[invalid=true]:border-danger'

/** "Book on WhatsApp instead", for errors the patient can't fix themselves. */
export function WhatsAppButton({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-[#1fa855] px-4 text-sm font-semibold text-white">
      <WhatsAppIcon size={16} /> WhatsApp
    </a>
  )
}

export function Submit({ label, pending, disabled }: { label: string; pending: string; disabled?: boolean }) {
  const status = useFormStatus()
  return (
    <button
      type="submit"
      disabled={status.pending || disabled}
      className="group inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-green-700 px-8 text-base font-semibold text-white shadow-soft transition-colors hover:bg-green-800 disabled:opacity-70 md:w-auto"
    >
      {status.pending ? (
        <>
          <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
          {pending}
        </>
      ) : (
        <>
          {label}
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </>
      )}
    </button>
  )
}

export function DetailsForm(props: DetailsFormProps) {
  const { t, errors } = props
  const [state, formAction] = useActionState(props.action, {} as BookingFormState)
  const v = state.values ?? props.saved ?? {}
  const fe = state.fieldErrors ?? {}
  const [preparingPhotos, setPreparingPhotos] = useState(false)
  const photoCount = props.saved?.photoCount ?? 0

  const errorText = (code?: string) => (code ? errors[code] : undefined)

  return (
    <form action={formAction} className="space-y-6" noValidate={false}>
      {Object.entries(props.carry).map(([k, val]) => (
        <input key={k} type="hidden" name={k} value={val} />
      ))}
      {/* Honeypot for bots: hidden from people and assistive tech. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {state.error && (
        <div role="alert" className="rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3.5 text-[0.95rem] text-danger">
          <p className="font-semibold">{errors[state.error] ?? errors.generic}</p>
          {(state.error === 'rateLimited' || state.error === 'generic') && <WhatsAppButton href={props.whatsappHref} />}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="bk-name" className="mb-1.5 block text-sm font-semibold text-ink">
            {t.name}
          </label>
          <input
            id="bk-name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            placeholder={t.namePlaceholder}
            defaultValue={v.name}
            aria-invalid={fe.name ? true : undefined}
            aria-describedby={fe.name ? 'bk-name-err' : undefined}
            className={cn(input, 'h-13')}
          />
          {fe.name && (
            <p id="bk-name-err" className="mt-1.5 text-sm text-danger">
              {errorText(fe.name)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="bk-phone" className="mb-1.5 block text-sm font-semibold text-ink">
            {t.phone}
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-[1rem] font-medium text-muted" aria-hidden>
              +91
            </span>
            <input
              id="bk-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              required
              autoComplete="tel-national"
              placeholder="98765 43210"
              defaultValue={v.phone}
              aria-invalid={fe.phone ? true : undefined}
              aria-describedby={fe.phone ? 'bk-phone-err' : 'bk-phone-hint'}
              className={cn(input, 'h-13 pl-14 tabular-nums')}
            />
          </div>
          {fe.phone ? (
            <p id="bk-phone-err" className="mt-1.5 text-sm text-danger">
              {errorText(fe.phone)}
            </p>
          ) : (
            <p id="bk-phone-hint" className="mt-1.5 text-xs text-muted">
              {t.phoneHint}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="bk-email" className="mb-1.5 block text-sm font-semibold text-ink">
          {t.email} <span className="font-normal text-muted">({t.optional})</span>
        </label>
        <input
          id="bk-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={120}
          defaultValue={v.email}
          aria-invalid={fe.email ? true : undefined}
          aria-describedby={fe.email ? 'bk-email-err' : 'bk-email-hint'}
          className={cn(input, 'h-13')}
        />
        {fe.email ? (
          <p id="bk-email-err" className="mt-1.5 text-sm text-danger">
            {errorText(fe.email)}
          </p>
        ) : (
          <p id="bk-email-hint" className="mt-1.5 text-xs text-muted">
            {t.emailHint}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="bk-previous" className="mb-1.5 block text-sm font-semibold text-ink">
          {t.previousTreatment}
        </label>
        <textarea
          id="bk-previous"
          name="previousTreatment"
          rows={3}
          required
          minLength={INTAKE.previousTreatmentMin}
          maxLength={INTAKE.previousTreatmentMax}
          placeholder={t.previousTreatmentPlaceholder}
          defaultValue={v.previousTreatment}
          aria-invalid={fe.previousTreatment ? true : undefined}
          aria-describedby={fe.previousTreatment ? 'bk-previous-err' : 'bk-previous-hint'}
          className={cn(input, 'min-h-24 py-3 leading-relaxed')}
        />
        {fe.previousTreatment ? (
          <p id="bk-previous-err" className="mt-1.5 text-sm text-danger">
            {errorText(fe.previousTreatment)}
          </p>
        ) : (
          <p id="bk-previous-hint" className="mt-1.5 text-xs text-muted">
            {t.previousTreatmentHint}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="bk-concern" className="mb-1.5 block text-sm font-semibold text-ink">
          {t.concern}
        </label>
        <textarea
          id="bk-concern"
          name="concern"
          rows={4}
          required
          minLength={INTAKE.concernMin}
          maxLength={INTAKE.concernMax}
          placeholder={t.concernPlaceholder}
          defaultValue={v.concern}
          aria-invalid={fe.concern ? true : undefined}
          aria-describedby={fe.concern ? 'bk-concern-err' : 'bk-concern-hint'}
          className={cn(input, 'min-h-28 py-3 leading-relaxed')}
        />
        {fe.concern ? (
          <p id="bk-concern-err" className="mt-1.5 text-sm text-danger">
            {errorText(fe.concern)}
          </p>
        ) : (
          <p id="bk-concern-hint" className="mt-1.5 text-xs text-muted">
            {format(t.concernHint, { min: INTAKE.concernMin })}
          </p>
        )}
      </div>

      <IntakePhotos
        key={state.at ?? 0}
        label={t.photos}
        optional={t.optional}
        hint={`${format(t.photosHint, { max: INTAKE.maxPhotos })}${photoCount ? ` ${format(t.photosSaved, { count: photoCount })}` : ''}`}
        chosenLabel={t.photosChosen}
        preparingLabel={t.photosPreparing}
        error={errorText(fe.photos)}
        onPreparing={setPreparingPhotos}
      />

      <div>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-cream/50 p-4">
          <input
            type="checkbox"
            name="consent"
            required
            defaultChecked={v.consent}
            aria-invalid={fe.consent ? true : undefined}
            className="mt-0.5 size-5 shrink-0 accent-green-700"
          />
          <span className="text-sm leading-relaxed text-ink/85">
            {t.consent}{' '}
            <Link href={props.privacyHref} className="font-semibold text-green-800 underline underline-offset-2" target="_blank">
              {t.privacy}
            </Link>
          </span>
        </label>
        {fe.consent && <p className="mt-1.5 text-sm text-danger">{errorText(fe.consent)}</p>}
      </div>

      {props.turnstileSiteKey && <Turnstile siteKey={props.turnstileSiteKey} name="cf-turnstile-response" action="booking" language={props.locale} resetKey={state.at} />}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
        <Submit label={preparingPhotos ? t.photosPreparing : t.continue} pending={t.saving} disabled={preparingPhotos} />
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Lock className="size-3.5 shrink-0" aria-hidden />
          {t.secure}
        </p>
      </div>
    </form>
  )
}
