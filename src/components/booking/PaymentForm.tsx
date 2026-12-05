'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { ArrowRight, Clock, CreditCard, Link2, Lock } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { format } from '@/i18n/translate'
import type { BookingFormState } from '@/lib/booking/form-types'
import { Submit, WhatsAppButton } from './DetailsForm'

type PaymentDict = {
  paymentHeading: string
  payOnline: string
  payOnlineHint: string
  payAtClinic: string
  payAtClinicHint: string
  payLater: string
  payLaterHint: string
  noFee: string
  submitConfirm: string
  submitPay: string
  submitting: string
  secure: string
  holdNote: string
}

export type PaymentFormProps = {
  action: (prev: BookingFormState, fd: FormData) => Promise<BookingFormState>
  hidden: { service: string; mode: 'in_clinic' | 'video'; start: string }
  paymentOptions: ('online' | 'at_clinic')[]
  feeLabel: string | null
  holdMinutes: number
  t: PaymentDict
  errors: Record<string, string>
  pickAnotherHref: string
  detailsHref: string
  whatsappHref: string
}

/** Last booking step: how to pay, then book the time (the patient's details were given in step 1). */
export function PaymentForm(props: PaymentFormProps) {
  const { t, errors } = props
  const [state, formAction] = useActionState(props.action, {} as BookingFormState)
  const fe = state.fieldErrors ?? {}
  const chosen = state.values?.payment
  const [payment, setPayment] = useState<string>(chosen && props.paymentOptions.includes(chosen as 'online') ? chosen : props.paymentOptions[0])
  const isVideo = props.hidden.mode === 'video'
  const free = props.feeLabel == null
  const paysOnline = payment === 'online' && !free

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="service" value={props.hidden.service} />
      <input type="hidden" name="mode" value={props.hidden.mode} />
      <input type="hidden" name="start" value={props.hidden.start} />

      {state.error && (
        <div role="alert" className="rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3.5 text-[0.95rem] text-danger">
          <p className="font-semibold">{errors[state.error] ?? errors.generic}</p>
          {(state.error === 'slotTaken' || state.error === 'detailsMissing') && (
            <Link
              href={state.error === 'slotTaken' ? props.pickAnotherHref : props.detailsHref}
              className="mt-2 inline-flex items-center gap-1.5 font-semibold text-green-900 underline underline-offset-4"
            >
              {state.error === 'slotTaken' ? errors.pickAnother : errors.fillDetails} <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
          {(state.error === 'rateLimited' || state.error === 'generic') && <WhatsAppButton href={props.whatsappHref} />}
        </div>
      )}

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
              const Icon = online ? CreditCard : Link2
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
        {fe.payment && <p className="mt-1.5 text-sm text-danger">{errors[fe.payment]}</p>}
      </fieldset>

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
