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
      <Card title="Search engines">
        <p className="mb-4 text-xs text-muted">
          Verification codes prove to Google Search Console and Bing Webmaster Tools that you own the site. Paste the code or the whole
          meta tag they give you, then submit the sitemap there: <code>/sitemap.xml</code>.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Google Search Console code" name="seo_google" hint="From the “HTML tag” verification method.">
            <Input name="seo_google" defaultValue={site.seo.googleVerification} maxLength={200} />
          </Field>
          <Field label="Bing Webmaster Tools code" name="seo_bing" hint="The msvalidate.01 meta tag content.">
            <Input name="seo_bing" defaultValue={site.seo.bingVerification} maxLength={200} />
          </Field>
          <Field label="Site keywords (English)" name="seo_keywords_en" hint="Comma-separated. Used on pages that have no keywords of their own.">
            <Textarea name="seo_keywords_en" rows={3} defaultValue={site.seo.keywords.en} maxLength={1000} />
          </Field>
          <Field label="Site keywords (Hindi)" name="seo_keywords_hi">
            <Textarea name="seo_keywords_hi" rows={3} defaultValue={site.seo.keywords.hi ?? ''} maxLength={1000} lang="hi" />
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
