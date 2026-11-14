import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { siteSettingsSchema } from '@/lib/settings-schema'
import { defaultSite } from '@/config/site'
import { SiteForm } from './SiteForm'

export const metadata: Metadata = { title: 'Website settings' }
export const instant = false

export default async function SiteSettingsPage() {
  await requireRole('settings')
  const { data } = await serviceDb().from('settings').select('value').eq('key', 'site').maybeSingle()
  const parsed = siteSettingsSchema.safeParse({ ...defaultSite, ...((data?.value as object) ?? {}) })
  return <SiteForm site={parsed.success ? parsed.data : defaultSite} />
}
