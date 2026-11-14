'use client'
import { useActionState } from 'react'
import type { SiteSettings } from '@/lib/settings-schema'
import { saveSite } from '../actions'
import { Card, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export function SiteForm({ site }: { site: SiteSettings }) {
  const [state, action] = useActionState(saveSite, initialActionState)
  return (
    <form action={action} className="space-y-6">
      <Card title="WhatsApp button message">
        <p className="mb-4 text-xs text-muted">
          Pre-filled when a visitor taps WhatsApp. The page they were reading is added automatically, e.g. “Regarding: Acne treatment”.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="English" name="wa_en">
            <Textarea name="wa_en" rows={3} defaultValue={site.whatsappMessage.en} required />
          </Field>
          <Field label="Hindi" name="wa_hi">
            <Textarea name="wa_hi" rows={3} defaultValue={site.whatsappMessage.hi ?? ''} lang="hi" />
          </Field>
        </div>
      </Card>
      <Card title="Announcement bar">
        <p className="mb-4 text-xs text-muted">Optional one-line notice at the top of every page (e.g. holiday closure). Leave English empty to hide it.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="English" name="announcement_en">
            <Input name="announcement_en" defaultValue={site.announcement?.en ?? ''} maxLength={160} />
          </Field>
          <Field label="Hindi" name="announcement_hi">
            <Input name="announcement_hi" defaultValue={site.announcement?.hi ?? ''} maxLength={160} lang="hi" />
          </Field>
        </div>
      </Card>
      <Card title="Analytics">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Provider" name="analytics_provider">
            <Select name="analytics_provider" defaultValue={site.analytics.provider}>
              <option value="none">None</option>
              <option value="ga4">Google Analytics 4</option>
              <option value="plausible">Plausible</option>
            </Select>
          </Field>
          <Field label="Measurement ID / domain" name="analytics_id" hint="GA4: G-XXXXXXX. Plausible: your site domain.">
            <Input name="analytics_id" defaultValue={site.analytics.id} />
          </Field>
        </div>
      </Card>
      <div className="flex items-center gap-4">
        <SubmitButton>Save website settings</SubmitButton>
        <div className="flex-1">
          <FormNotice state={state} />
        </div>
      </div>
    </form>
  )
}
