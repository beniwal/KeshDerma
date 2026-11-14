'use client'
import { useActionState, useState } from 'react'
import { Checkbox, Field, FormNotice, Input, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

/** Owner-only refund: full or partial, with a reason and an explicit confirmation. */
export function RefundForm({
  action,
  paymentId,
  refundableLabel,
  refundableRupees,
  provider,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  paymentId: string
  refundableLabel: string
  refundableRupees: string
  provider: string
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [mode, setMode] = useState<'full' | 'partial'>('full')
  const fe = state.fieldErrors ?? {}
  return (
    <form action={formAction} className="space-y-4" data-testid="refund-form">
      <input type="hidden" name="id" value={paymentId} />
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1.5 text-sm font-medium text-ink">Refund</legend>
        {(['full', 'partial'] as const).map((m) => (
          <label
            key={m}
            className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${mode === m ? 'border-green-700 bg-green-50 text-green-900' : 'border-line-strong bg-white'}`}
          >
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="accent-green-700" />
            {m === 'full' ? `Full (${refundableLabel})` : 'Partial'}
          </label>
        ))}
      </fieldset>
      {mode === 'partial' && (
        <Field label="Refund amount (₹)" name="amount" required error={fe.amount} hint={`Up to ${refundableLabel}.`}>
          <Input name="amount" inputMode="decimal" required placeholder={refundableRupees} invalid={!!fe.amount} />
        </Field>
      )}
      {mode === 'full' && <input type="hidden" name="amount" value="" />}
      <Field label="Reason" name="reason" required error={fe.reason} hint="Printed on the credit note and sent to the patient.">
        <Textarea name="reason" required rows={2} maxLength={300} invalid={!!fe.reason} />
      </Field>
      <Checkbox
        name="confirm"
        label="I confirm this refund"
        hint={provider === 'razorpay' ? 'Razorpay returns the money to the original payment method (5–7 working days). This cannot be undone.' : 'Record that the money was returned in person at the desk. This cannot be undone.'}
      />
      {fe.confirm && <p className="text-xs text-danger">{fe.confirm}</p>}
      <FormNotice state={state} />
      <SubmitButton variant="danger" pendingLabel="Refunding…">
        Issue refund
      </SubmitButton>
    </form>
  )
}
