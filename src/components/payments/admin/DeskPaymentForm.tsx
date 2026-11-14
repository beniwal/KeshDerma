'use client'
import { useActionState } from 'react'
import { Field, FormNotice, Input, Select } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

/** Record a payment taken at reception (cash, or UPI/card on the clinic's own terminal). */
export function DeskPaymentForm({
  action,
  defaults,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  defaults: { ref?: string; amount?: string }
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={formAction} className="space-y-4" data-testid="desk-payment-form">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Booking ref" name="ref" required error={fe.ref}>
          <Input name="ref" required maxLength={8} defaultValue={defaults.ref} className="font-mono uppercase" invalid={!!fe.ref} />
        </Field>
        <Field label="Amount received (₹)" name="amount" required error={fe.amount}>
          <Input name="amount" required inputMode="decimal" defaultValue={defaults.amount} invalid={!!fe.amount} />
        </Field>
        <Field label="Paid by" name="method" required>
          <Select name="method" defaultValue="cash">
            <option value="cash">Cash</option>
            <option value="upi">UPI (clinic QR)</option>
            <option value="card">Card (clinic terminal)</option>
          </Select>
        </Field>
      </div>
      <Field label="Note (optional)" name="note" error={fe.note} hint="e.g. UPI reference or terminal slip number.">
        <Input name="note" maxLength={80} />
      </Field>
      <FormNotice state={state} />
      <SubmitButton pendingLabel="Recording…">Record payment and send receipt</SubmitButton>
    </form>
  )
}
