'use client'
import { useActionState, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { ClinicSettings } from '@/lib/settings-schema'
import { saveClinic } from './actions'
import { Card, Field, FormNotice, Input } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

type Hour = ClinicSettings['hours'][number]

export function ClinicForm({ clinic }: { clinic: ClinicSettings }) {
  const [state, action] = useActionState(saveClinic, initialActionState)
  const [hours, setHours] = useState<Hour[]>(clinic.hours)
  const fe = state.fieldErrors ?? {}
  const err = (k: string) => fe[k]

  const setHour = (i: number, patch: Partial<Hour>) => setHours((h) => h.map((row, j) => (j === i ? { ...row, ...patch } : row)))

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="hours" value={JSON.stringify(hours)} />

      <Card title="Identity">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Clinic name" name="name" error={err('name')} required>
            <Input name="name" defaultValue={clinic.name} required />
          </Field>
          <Field label="Legal name (on invoices)" name="legalName" error={err('legalName')} required>
            <Input name="legalName" defaultValue={clinic.legalName} required />
          </Field>
          <Field label="Tagline (English)" name="tagline_en" error={err('tagline.en')}>
            <Input name="tagline_en" defaultValue={clinic.tagline.en} />
          </Field>
          <Field label="Tagline (Hindi)" name="tagline_hi">
            <Input name="tagline_hi" defaultValue={clinic.tagline.hi ?? ''} lang="hi" />
          </Field>
          <Field label="Doctor name (English)" name="doctorName_en" error={err('doctorName.en')}>
            <Input name="doctorName_en" defaultValue={clinic.doctorName.en} />
          </Field>
          <Field label="Doctor name (Hindi)" name="doctorName_hi">
            <Input name="doctorName_hi" defaultValue={clinic.doctorName.hi ?? ''} lang="hi" />
          </Field>
        </div>
      </Card>

      <Card title="Contact">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Phone" name="phone" error={err('phone')} hint="Shown on the site and used for the Call button." required>
            <Input name="phone" defaultValue={clinic.phone} inputMode="tel" required />
          </Field>
          <Field label="WhatsApp number" name="whatsapp" error={err('whatsapp')} hint="Used for the WhatsApp buttons." required>
            <Input name="whatsapp" defaultValue={clinic.whatsapp} inputMode="tel" required />
          </Field>
          <Field label="Email" name="email" error={err('email')} required>
            <Input name="email" type="email" defaultValue={clinic.email} required />
          </Field>
        </div>
      </Card>

      <Card title="Address and map">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Address line 1" name="line1" error={err('address.line1')} required>
            <Input name="line1" defaultValue={clinic.address.line1} required />
          </Field>
          <Field label="Address line 2" name="line2">
            <Input name="line2" defaultValue={clinic.address.line2} />
          </Field>
          <Field label="City" name="city" error={err('address.city')} hint='Used in page titles such as "Acne treatment in {city}".' required>
            <Input name="city" defaultValue={clinic.address.city} required />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="State" name="state" error={err('address.state')} className="col-span-1">
              <Input name="state" defaultValue={clinic.address.state} />
            </Field>
            <Field label="GST state code" name="stateCode" error={err('address.stateCode')}>
              <Input name="stateCode" defaultValue={clinic.address.stateCode} inputMode="numeric" maxLength={2} />
            </Field>
            <Field label="PIN code" name="pincode" error={err('address.pincode')}>
              <Input name="pincode" defaultValue={clinic.address.pincode} inputMode="numeric" maxLength={6} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude" name="lat" error={err('geo.lat')}>
              <Input name="lat" defaultValue={clinic.geo.lat} inputMode="decimal" />
            </Field>
            <Field label="Longitude" name="lng" error={err('geo.lng')}>
              <Input name="lng" defaultValue={clinic.geo.lng} inputMode="decimal" />
            </Field>
          </div>
          <Field label="Google Maps link" name="mapUrl" error={err('mapUrl')} hint="Share → Copy link from Google Maps.">
            <Input name="mapUrl" type="url" defaultValue={clinic.mapUrl} />
          </Field>
          <Field label="Google Place ID" name="googlePlaceId" hint="Needed to show Google reviews. Find it with Google's Place ID Finder.">
            <Input name="googlePlaceId" defaultValue={clinic.googlePlaceId} />
          </Field>
          <Field label="Google review link" name="googleReviewUrl" error={err('googleReviewUrl')} hint="The 'Ask for reviews' link from your Google Business Profile.">
            <Input name="googleReviewUrl" type="url" defaultValue={clinic.googleReviewUrl} />
          </Field>
          <Field label="GSTIN" name="gstin" error={err('gstin')} hint="Leave empty if the clinic is not GST-registered.">
            <Input name="gstin" defaultValue={clinic.gstin} maxLength={15} className="uppercase" />
          </Field>
        </div>
      </Card>

      <Card
        title="Clinic hours (shown on the website)"
        actions={
          <button
            type="button"
            onClick={() => setHours((h) => [...h, { days: { en: '', hi: '' }, open: '10:00', close: '18:00' }])}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-800"
          >
            <Plus className="size-4" aria-hidden /> Add row
          </button>
        }
      >
        <p className="mb-4 text-xs text-muted">Online booking slots are set separately in Schedule & holidays. Leave times empty for a closed day.</p>
        <div className="space-y-3">
          {hours.map((h, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 md:grid-cols-[1fr_1fr_7rem_7rem_auto]">
              <Input aria-label="Days (English)" value={h.days.en} placeholder="Monday – Saturday" onChange={(e) => setHour(i, { days: { ...h.days, en: e.target.value } })} />
              <Input aria-label="Days (Hindi)" lang="hi" value={h.days.hi ?? ''} placeholder="सोमवार – शनिवार" onChange={(e) => setHour(i, { days: { ...h.days, hi: e.target.value } })} />
              <Input aria-label="Opens" type="time" value={h.open ?? ''} onChange={(e) => setHour(i, { open: e.target.value || null })} />
              <Input aria-label="Closes" type="time" value={h.close ?? ''} onChange={(e) => setHour(i, { close: e.target.value || null })} />
              <button type="button" onClick={() => setHours((all) => all.filter((_, j) => j !== i))} className="flex items-center justify-center rounded-xl border border-line px-3 text-muted hover:text-danger" aria-label="Remove row">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
        {err('hours') && <p className="mt-2 text-xs text-danger">{err('hours')}</p>}
      </Card>

      <Card title="Social links and figures">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Instagram URL" name="instagram" error={err('social.instagram')}>
            <Input name="instagram" type="url" defaultValue={clinic.social.instagram} />
          </Field>
          <Field label="Facebook URL" name="facebook" error={err('social.facebook')}>
            <Input name="facebook" type="url" defaultValue={clinic.social.facebook} />
          </Field>
          <Field label="YouTube URL" name="youtube" error={err('social.youtube')}>
            <Input name="youtube" type="url" defaultValue={clinic.social.youtube} />
          </Field>
          <Field label="Years in practice" name="years" error={err('stats.years')}>
            <Input name="years" type="number" min={0} defaultValue={clinic.stats.years} />
          </Field>
          <Field label="Patients treated" name="patients" error={err('stats.patients')} hint="Use a figure you can stand behind.">
            <Input name="patients" type="number" min={0} defaultValue={clinic.stats.patients} />
          </Field>
          <Field label="Treatments offered" name="treatments" error={err('stats.treatments')}>
            <Input name="treatments" type="number" min={0} defaultValue={clinic.stats.treatments} />
          </Field>
        </div>
      </Card>

      <div className="sticky bottom-20 z-10 flex items-center gap-4 rounded-2xl border border-line bg-white/95 p-3 shadow-soft backdrop-blur lg:bottom-4">
        <SubmitButton>Save clinic details</SubmitButton>
        <div className="flex-1">
          <FormNotice state={state} />
        </div>
      </div>
    </form>
  )
}
