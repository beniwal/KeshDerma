'use client'
import { useActionState } from 'react'
import { Field, FormNotice, Input, Select, Textarea, Checkbox } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

export type ServiceFormValues = {
  slug: string
  name_en: string
  name_hi: string
  description_en: string
  description_hi: string
  duration_min: number
  fee_rupees: number
  modes: string[]
  payment_options: string
  sac_code: string
  gst_rate: number
  brand: string
  show_online: boolean
  active: boolean
  sort: number
}

/** Bilingual service editor. Fee is entered in rupees and stored in paise. */
export function ServiceForm({ action, values, readOnly }: { action: (p: ActionState, fd: FormData) => Promise<ActionState>; values: ServiceFormValues; readOnly?: boolean }) {
  const [state, formAction] = useActionState(action, initialActionState)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={formAction} className="space-y-6">
      <FormNotice state={state} />
      <fieldset disabled={readOnly} className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Name (English)" name="name_en" required error={fe.name_en}>
            <Input name="name_en" defaultValue={values.name_en} required invalid={Boolean(fe.name_en)} />
          </Field>
          <Field label="Name (Hindi)" name="name_hi" hint={values.name_hi ? undefined : 'Missing: Hindi pages fall back to English.'}>
            <Input name="name_hi" defaultValue={values.name_hi} lang="hi" />
          </Field>
          <Field label="Description (English)" name="description_en">
            <Textarea name="description_en" defaultValue={values.description_en} rows={3} />
          </Field>
          <Field label="Description (Hindi)" name="description_hi">
            <Textarea name="description_hi" defaultValue={values.description_hi} rows={3} lang="hi" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="URL slug" name="slug" required error={fe.slug} hint="Used in /book?service=…">
            <Input name="slug" defaultValue={values.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" invalid={Boolean(fe.slug)} />
          </Field>
          <Field label="Duration (min)" name="duration_min" required error={fe.duration_min}>
            <Input name="duration_min" type="number" min={5} max={240} step={5} defaultValue={values.duration_min} required />
          </Field>
          <Field label="Fee (₹)" name="fee_rupees" error={fe.fee_rupees} hint="0 = free">
            <Input name="fee_rupees" type="number" min={0} step="0.01" defaultValue={values.fee_rupees} />
          </Field>
          <Field label="Sort order" name="sort">
            <Input name="sort" type="number" min={0} max={999} defaultValue={values.sort} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Consultation modes</legend>
            <div className="flex flex-col gap-2">
              <Checkbox name="modes" value="in_clinic" defaultChecked={values.modes.includes('in_clinic')} label="In clinic" />
              <Checkbox name="modes" value="video" defaultChecked={values.modes.includes('video')} label="Video" />
            </div>
            {fe.modes && <p className="mt-1 text-xs text-danger">{fe.modes}</p>}
          </fieldset>
          <Field label="Payment" name="payment_options" hint="Video consultations are always prepaid when online payment is allowed.">
            <Select name="payment_options" defaultValue={values.payment_options}>
              <option value="both">Online now or pay later</option>
              <option value="online">Online only (prepaid)</option>
              <option value="at_clinic">Pay later only (payment link)</option>
            </Select>
          </Field>
          <Field label="Brand" name="brand">
            <Select name="brand" defaultValue={values.brand}>
              <option value="both">Hair & skin</option>
              <option value="kesh">Kesh (hair)</option>
              <option value="derma">Derma (skin)</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="SAC code" name="sac_code" error={fe.sac_code}>
              <Input name="sac_code" defaultValue={values.sac_code} inputMode="numeric" />
            </Field>
            <Field label="GST %" name="gst_rate">
              <Input name="gst_rate" type="number" min={0} max={28} step="0.01" defaultValue={values.gst_rate} />
            </Field>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 rounded-xl border border-line bg-ivory/60 p-4">
          <Checkbox name="active" defaultChecked={values.active} label="Active" hint="Inactive services cannot be booked at all." />
          <Checkbox name="show_online" defaultChecked={values.show_online} label="Show on the website" hint="Hidden services can still be booked by staff." />
        </div>
      </fieldset>
      {!readOnly && <SubmitButton pendingLabel="Saving…">Save service</SubmitButton>}
    </form>
  )
}
