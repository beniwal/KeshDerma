import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { publicDb, serviceDb } from '@/lib/supabase/clients'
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

type SettingKey = 'clinic' | 'booking' | 'site'

async function readSetting(key: SettingKey): Promise<unknown> {
  const { data, error } = await publicDb().from('settings').select('value').eq('key', key).maybeSingle()
  if (error) throw new Error(`settings.${key}: ${error.message}`)
  return data?.value ?? null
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
  const { data } = await serviceDb().from('settings').select('value').eq('key', 'clinic').maybeSingle()
  const parsed = clinicSettingsSchema.safeParse(merge(defaultClinic, data?.value))
  return parsed.success ? parsed.data : defaultClinic
}

export async function getBookingSettingsFresh(): Promise<BookingSettings> {
  const { data } = await serviceDb().from('settings').select('value').eq('key', 'booking').maybeSingle()
  const parsed = bookingSettingsSchema.safeParse(merge(defaultBooking, data?.value))
  return parsed.success ? parsed.data : defaultBooking
}
