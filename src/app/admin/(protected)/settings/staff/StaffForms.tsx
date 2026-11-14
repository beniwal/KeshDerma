'use client'
import { useActionState, useState } from 'react'
import { inviteStaff, updateStaff } from '../actions'
import { Field, FormNotice, Input, Select } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

type Doctor = { id: string; name: string }

export function InviteForm({ doctors }: { doctors: Doctor[] }) {
  const [state, action] = useActionState(inviteStaff, initialActionState)
  const [role, setRole] = useState('reception')
  return (
    <form action={action} className="space-y-4">
      <Field label="Full name" name="full_name" error={state.fieldErrors?.full_name} required>
        <Input name="full_name" required />
      </Field>
      <Field label="Email" name="email" error={state.fieldErrors?.email} hint="They will receive a link to set their password." required>
        <Input name="email" type="email" required />
      </Field>
      <Field label="Role" name="role">
        <Select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="reception">Reception</option>
          <option value="doctor">Doctor</option>
          <option value="editor">Content editor</option>
          <option value="owner">Owner</option>
        </Select>
      </Field>
      {role === 'doctor' && (
        <Field label="Doctor profile" name="doctor_id" error={state.fieldErrors?.doctor_id}>
          <Select name="doctor_id" defaultValue="">
            <option value="">Choose…</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FormNotice state={state} />
      <SubmitButton pendingLabel="Sending…">Send invitation</SubmitButton>
    </form>
  )
}

export function StaffRowForm({
  staff,
  doctors,
  isSelf,
}: {
  staff: { user_id: string; role: string; doctor_id: string | null; active: boolean }
  doctors: Doctor[]
  isSelf: boolean
}) {
  const [state, action] = useActionState(updateStaff, initialActionState)
  const [role, setRole] = useState(staff.role)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="user_id" value={staff.user_id} />
      <div className="w-36">
      <Select name="role" value={role} onChange={(e) => setRole(e.target.value)} disabled={isSelf} className="h-9 py-1 text-sm" aria-label="Role">
        <option value="owner">Owner</option>
        <option value="doctor">Doctor</option>
        <option value="reception">Reception</option>
        <option value="editor">Editor</option>
      </Select>
      </div>
      {isSelf && <input type="hidden" name="role" value={staff.role} />}
      {role === 'doctor' && (
        <div className="w-40">
        <Select name="doctor_id" defaultValue={staff.doctor_id ?? ''} className="h-9 py-1 text-sm" aria-label="Doctor profile">
          <option value="">Choose…</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        </div>
      )}
      <input type="hidden" name="active" value={String(staff.active)} />
      <SubmitButton variant="light" className="h-9 px-3 text-xs">
        Save
      </SubmitButton>
      {!isSelf && (
        <SubmitButton
          variant="light"
          className="h-9 px-3 text-xs"
          name="active"
          value={staff.active ? 'false' : 'true'}
          confirm={staff.active ? 'Deactivate this login? They will be signed out and blocked.' : undefined}
        >
          {staff.active ? 'Deactivate' : 'Reactivate'}
        </SubmitButton>
      )}
      {(state.error || state.message) && (
        <span className={`basis-full text-xs ${state.error ? 'text-danger' : 'text-green-800'}`}>{state.error ?? state.message}</span>
      )}
    </form>
  )
}
