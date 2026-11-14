'use client'
import { useActionState } from 'react'
import type { BookingSettings } from '@/lib/settings-schema'
import { saveBooking } from '../actions'
import { Card, Field, FormNotice, Input } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export function BookingPolicyForm({ booking }: { booking: BookingSettings }) {
  const [state, action] = useActionState(saveBooking, initialActionState)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={action} className="space-y-6">
      <Card title="Online payment hold">
        <Field
          label="Hold a slot for (minutes)"
          name="holdMinutes"
          error={fe.holdMinutes}
          hint="While a patient is paying online, the slot is reserved for this long. Between 5 and 30."
        >
          <Input name="holdMinutes" type="number" min={5} max={30} defaultValue={booking.holdMinutes} className="max-w-40" />
        </Field>
      </Card>
      <Card title="Patient self-service">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Patients can reschedule until (hours before)" name="rescheduleCutoffHours" error={fe.rescheduleCutoffHours}>
            <Input name="rescheduleCutoffHours" type="number" min={0} max={72} defaultValue={booking.rescheduleCutoffHours} />
          </Field>
          <Field label="Patients can cancel until (hours before)" name="cancelCutoffHours" error={fe.cancelCutoffHours}>
            <Input name="cancelCutoffHours" type="number" min={0} max={72} defaultValue={booking.cancelCutoffHours} />
          </Field>
        </div>
      </Card>
      <Card title="Refunds on cancellation">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Full refund if cancelled at least (hours before)" name="fullRefundBeforeHours" error={fe.fullRefundBeforeHours}>
            <Input name="fullRefundBeforeHours" type="number" min={0} max={168} defaultValue={booking.fullRefundBeforeHours} />
          </Field>
          <Field label="Refund for later cancellations (%)" name="lateCancelRefundPercent" error={fe.lateCancelRefundPercent} hint="0 means no refund for late cancellations.">
            <Input name="lateCancelRefundPercent" type="number" min={0} max={100} defaultValue={booking.lateCancelRefundPercent} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted">These numbers also appear on the public cancellation &amp; refund policy page.</p>
      </Card>
      <Card title="Reminders">
        <Field
          label="Send WhatsApp reminders (hours before, comma separated)"
          name="reminderHoursBefore"
          error={fe.reminderHoursBefore}
          hint="For example: 24, 2. Up to three reminders."
        >
          <Input name="reminderHoursBefore" defaultValue={booking.reminderHoursBefore.join(', ')} className="max-w-60" />
        </Field>
      </Card>
      <div className="flex items-center gap-4">
        <SubmitButton>Save booking policy</SubmitButton>
        <div className="flex-1">
          <FormNotice state={state} />
        </div>
      </div>
    </form>
  )
}
