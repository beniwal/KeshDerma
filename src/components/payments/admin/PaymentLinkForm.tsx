'use client'
import { useActionState } from 'react'
import { Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

export function PaymentLinkForm({
  action,
  defaults,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  defaults: { name?: string; phone?: string; email?: string; amount?: string; purpose?: string; ref?: string; locale?: 'en' | 'hi' }
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={formAction} className="space-y-5" data-testid="payment-link-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Patient name" name="name" required error={fe.name}>
          <Input name="name" required maxLength={80} defaultValue={defaults.name} invalid={!!fe.name} autoComplete="off" />
        </Field>
        <Field label="Mobile (WhatsApp)" name="phone" required error={fe.phone} hint="The link is sent on WhatsApp to this number.">
          <Input name="phone" required inputMode="tel" defaultValue={defaults.phone} invalid={!!fe.phone} placeholder="98765 43210" autoComplete="off" />
        </Field>
        <Field label="Email (optional)" name="email" error={fe.email}>
          <Input name="email" type="email" defaultValue={defaults.email} invalid={!!fe.email} autoComplete="off" />
        </Field>
        <Field label="Amount (₹)" name="amount" required error={fe.amount} hint="GST-inclusive total the patient pays.">
          <Input name="amount" required inputMode="decimal" defaultValue={defaults.amount} invalid={!!fe.amount} placeholder="500" />
        </Field>
      </div>
      <Field label="Purpose" name="purpose" required error={fe.purpose} hint="Shown to the patient and printed on the invoice, e.g. “Consultation fee” or “Hair oil (2 bottles)”.">
        <Textarea name="purpose" required maxLength={120} rows={2} defaultValue={defaults.purpose} invalid={!!fe.purpose} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Booking ref (optional)" name="ref" error={fe.ref} hint="Links the payment to a booking; a held booking is confirmed when paid.">
          <Input name="ref" maxLength={8} defaultValue={defaults.ref} invalid={!!fe.ref} className="font-mono uppercase" placeholder="AB12CD34" />
        </Field>
        <Field label="Link valid for" name="expiry" error={fe.expiry}>
          <Select name="expiry" defaultValue="7">
            <option value="1">1 day</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </Select>
        </Field>
        <Field label="Message language" name="locale">
          <Select name="locale" defaultValue={defaults.locale ?? 'en'}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </Select>
        </Field>
      </div>
      <FormNotice state={state} />
      <SubmitButton pendingLabel="Creating link…">Create and send link</SubmitButton>
    </form>
  )
}
