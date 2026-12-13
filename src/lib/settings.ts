import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { db, settings } from '@/lib/db'
import { TAGS } from '@/lib/cache-tags'
import { defaultBooking, defaultClinic, defaultSite } from '@/config/site'
import {
  bookingSettingsSchema,
  clinicSettingsSchema,
  siteSettingsSchema,
  type BookingSettings,
  type ClinicSettings,
  type SiteSettings,
} from '@/lib/settings-schema'

// The only settings keys the public site may read; any other key is staff-only.
const PUBLIC_KEYS = ['clinic', 'booking', 'site'] as const
type SettingKey = (typeof PUBLIC_KEYS)[number]

async function readSetting(key: SettingKey): Promise<unknown> {
  if (!PUBLIC_KEYS.includes(key)) return null
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key))
  return row?.value ?? null
}

function merge<T extends object>(defaults: T, value: unknown): T {
  if (!value || typeof value !== 'object') return defaults
  return { ...defaults, ...(value as Partial<T>) }
}

/** Clinic facts (name, phones, address, hours…). Cached; refreshed when admin saves settings. */
export async function getClinic(): Promise<ClinicSettings> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.settings)
  const parsed = clinicSettingsSchema.safeParse(merge(defaultClinic, await readSetting('clinic')))
  return parsed.success ? parsed.data : defaultClinic
}

export async function getBookingSettings(): Promise<BookingSettings> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.settings)
  const parsed = bookingSettingsSchema.safeParse(merge(defaultBooking, await readSetting('booking')))
  return parsed.success ? parsed.data : defaultBooking
}

export async function getSiteSettings(): Promise<SiteSettings> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.settings)
  const parsed = siteSettingsSchema.safeParse(merge(defaultSite, await readSetting('site')))
  return parsed.success ? parsed.data : defaultSite
}

/** Uncached read for request-time code paths (webhooks, invoices) that must see the latest values. */
export async function getClinicFresh(): Promise<ClinicSettings> {
  const parsed = clinicSettingsSchema.safeParse(merge(defaultClinic, await readSetting('clinic')))
  return parsed.success ? parsed.data : defaultClinic
}

export async function getBookingSettingsFresh(): Promise<BookingSettings> {
  const parsed = bookingSettingsSchema.safeParse(merge(defaultBooking, await readSetting('booking')))
  return parsed.success ? parsed.data : defaultBooking
}
