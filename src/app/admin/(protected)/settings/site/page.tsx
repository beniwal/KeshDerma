import type { Metadata } from 'next'
import { eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, settings } from '@/lib/db'
import { siteSettingsSchema } from '@/lib/settings-schema'
import { defaultSite } from '@/config/site'
import { SiteForm } from './SiteForm'

export const metadata: Metadata = { title: 'Website settings' }
export const instant = false

export default async function SiteSettingsPage() {
  await requireRole('settings')
  const [data] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, 'site'))
  const parsed = siteSettingsSchema.safeParse({ ...defaultSite, ...((data?.value as object) ?? {}) })
  return <SiteForm site={parsed.success ? parsed.data : defaultSite} />
}
