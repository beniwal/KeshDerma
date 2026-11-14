'use client'
import { useActionState } from 'react'
import { updateEnquiry } from '../actions'
import { Field, FormNotice, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export function EnquiryEditForm({
  enquiry,
  staff,
}: {
  enquiry: { id: string; status: string; assigned_to: string | null; notes: string | null }
  staff: { id: string; name: string }[]
}) {
  const [state, action] = useActionState(updateEnquiry, initialActionState)
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={enquiry.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Status" name="status">
          <Select name="status" defaultValue={enquiry.status}>
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="booked">Booked</option>
            <option value="closed">Closed</option>
          </Select>
        </Field>
        <Field label="Assigned to" name="assigned_to">
          <Select name="assigned_to" defaultValue={enquiry.assigned_to ?? ''}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Notes" name="notes" hint="Visible to clinic staff only.">
        <Textarea name="notes" rows={5} defaultValue={enquiry.notes ?? ''} maxLength={4000} />
      </Field>
      <FormNotice state={state} />
      <SubmitButton>Save</SubmitButton>
    </form>
  )
}
