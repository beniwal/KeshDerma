'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight, Lock, CreditCard, Building2, Clock } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { format } from '@/i18n/translate'
import type { BookingFormState } from '@/lib/booking/form-types'
import { Turnstile } from '@/components/forms/Turnstile'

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
  concern: string
  concernPlaceholder: string
  paymentHeading: string
  payOnline: string
  payOnlineHint: string
  payAtClinic: string
  payAtClinicHint: string
  payLater: string
  payLaterHint: string
  noFee: string
  consent: string
  privacy: string
  submitConfirm: string
  submitPay: string
  submitting: string
  secure: string
  holdNote: string
}

type ErrorsDict = Record<string, string>

export type DetailsFormProps = {
  action: (prev: BookingFormState, fd: FormData) => Promise<BookingFormState>
  hidden: { service: string; mode: 'in_clinic' | 'video'; start: string }
  paymentOptions: ('online' | 'at_clinic')[]
  feeLabel: string | null
  holdMinutes: number
  t: DetailsDict
  errors: ErrorsDict
  pickAnotherHref: string
  privacyHref: string
  turnstileSiteKey?: string | null
  locale: 'en' | 'hi'
}

const input =
  'w-full rounded-2xl border border-line-strong bg-white px-4 text-[1rem] text-ink placeholder:text-subtle transition-[border-color,box-shadow] focus:border-green-700 focus:ring-4 focus:ring-green-700/10 focus:outline-none aria-[invalid=true]:border-danger'

function Submit({ label, pending }: { label: string; pending: string }) {
  const status = useFormStatus()
  return (
    <button
      type="submit"
      disabled={status.pending}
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
  const v = state.values ?? {}
  const fe = state.fieldErrors ?? {}
  const initialPayment = v.payment && props.paymentOptions.includes(v.payment as 'online') ? v.payment : props.paymentOptions[0]
  const [payment, setPayment] = useState<string>(initialPayment)
  const isVideo = props.hidden.mode === 'video'
  const free = props.feeLabel == null
  const paysOnline = payment === 'online' && !free

  const errorText = (code?: string) => (code ? errors[code] : undefined)

  return (
    <form action={formAction} className="space-y-6" noValidate={false}>
      <input type="hidden" name="service" value={props.hidden.service} />
      <input type="hidden" name="mode" value={props.hidden.mode} />
      <input type="hidden" name="start" value={props.hidden.start} />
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
          {state.error === 'slotTaken' && (
            <Link href={props.pickAnotherHref} className="mt-2 inline-flex items-center gap-1.5 font-semibold text-green-900 underline underline-offset-4">
              {errors.pickAnother} <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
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
        <label htmlFor="bk-concern" className="mb-1.5 block text-sm font-semibold text-ink">
          {t.concern} <span className="font-normal text-muted">({t.optional})</span>
        </label>
        <textarea
          id="bk-concern"
          name="concern"
          rows={3}
          maxLength={1000}
          placeholder={t.concernPlaceholder}
          defaultValue={v.concern}
          className={cn(input, 'min-h-24 py-3 leading-relaxed')}
        />
      </div>

      <fieldset>
        <legend className="mb-2.5 text-sm font-semibold text-ink">{t.paymentHeading}</legend>
        {free ? (
          <p className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-[0.95rem] text-green-900">
            <input type="hidden" name="payment" value="at_clinic" />
            {t.noFee}
          </p>
        ) : (
          <div className={cn('grid gap-3', props.paymentOptions.length > 1 && 'sm:grid-cols-2')}>
            {props.paymentOptions.map((opt) => {
              const online = opt === 'online'
              const title = online ? t.payOnline : isVideo ? t.payLater : t.payAtClinic
              const hint = online ? t.payOnlineHint : isVideo ? t.payLaterHint : t.payAtClinicHint
              const Icon = online ? CreditCard : Building2
              const checked = payment === opt
              return (
                <label
                  key={opt}
                  className={cn(
                    'relative flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-4 transition-colors',
                    checked ? 'border-green-700 ring-4 ring-green-700/10' : 'border-line-strong hover:border-green-700/60',
                  )}
                >
                  <input
                    type="radio"
                    name="payment"
                    value={opt}
                    checked={checked}
                    onChange={() => setPayment(opt)}
                    className="mt-1 size-[18px] shrink-0 accent-green-700"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <Icon className="size-4 text-green-700" aria-hidden />
                      {title}
                      {props.feeLabel && <span className="ml-auto pl-2 font-display text-lg text-green-950">{props.feeLabel}</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">{hint}</span>
                  </span>
                </label>
              )
            })}
          </div>
        )}
        {fe.payment && <p className="mt-1.5 text-sm text-danger">{errorText(fe.payment)}</p>}
      </fieldset>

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

      {props.turnstileSiteKey && <Turnstile name="cf-turnstile-response" action="booking" language={props.locale} resetKey={state.at} />}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
        <Submit label={paysOnline ? t.submitPay : t.submitConfirm} pending={t.submitting} />
        <p className="flex items-center gap-1.5 text-xs text-muted">
          {paysOnline ? <Clock className="size-3.5 shrink-0" aria-hidden /> : <Lock className="size-3.5 shrink-0" aria-hidden />}
          {paysOnline ? format(t.holdNote, { minutes: props.holdMinutes }) : t.secure}
        </p>
      </div>
    </form>
  )
}
