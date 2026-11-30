import { z } from 'zod'

export const i18nText = z.object({ en: z.string(), hi: z.string().optional() })
export type I18nText = z.infer<typeof i18nText>

/** A web link shown on public pages. z.url() alone also accepts javascript: and data: URLs. */
const webUrl = z.url({ protocol: /^https?$/ })
const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const clinicSettingsSchema = z.object({
  name: z.string().min(2),
  legalName: z.string().min(2),
  tagline: i18nText,
  doctorName: i18nText,
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +919876543210'),
  whatsapp: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +919876543210'),
  email: z.email(),
  address: z.object({
    line1: z.string().min(2),
    line2: z.string().optional().default(''),
    city: z.string().min(2),
    state: z.string().min(2),
    stateCode: z.string().regex(/^\d{2}$/, 'Two-digit GST state code'),
    pincode: z.string().regex(/^\d{6}$/, 'Six-digit PIN code'),
    country: z.string().default('IN'),
  }),
  geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  mapUrl: webUrl,
  googlePlaceId: z.string().default(''),
  googleReviewUrl: z.union([webUrl, z.literal('')]).default(''),
  gstin: z
    .string()
    .regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, 'Invalid GSTIN')
    .default(''),
  hours: z
    .array(
      z.object({
        days: i18nText,
        open: timeHHMM.nullable(),
        close: timeHHMM.nullable(),
      }),
    )
    .min(1),
  social: z.object({
    instagram: z.union([webUrl, z.literal('')]).default(''),
    facebook: z.union([webUrl, z.literal('')]).default(''),
    youtube: z.union([webUrl, z.literal('')]).default(''),
  }),
  stats: z.object({
    years: z.number().int().min(0),
    patients: z.number().int().min(0),
    treatments: z.number().int().min(0),
  }),
})
export type ClinicSettings = z.infer<typeof clinicSettingsSchema>

export const bookingSettingsSchema = z.object({
  holdMinutes: z.number().int().min(5).max(30),
  cancelCutoffHours: z.number().int().min(0).max(72),
  rescheduleCutoffHours: z.number().int().min(0).max(72),
  fullRefundBeforeHours: z.number().int().min(0).max(168),
  lateCancelRefundPercent: z.number().int().min(0).max(100),
  reminderHoursBefore: z.array(z.number().int().min(1).max(72)).max(3),
})
export type BookingSettings = z.infer<typeof bookingSettingsSchema>

export const siteSettingsSchema = z.object({
  whatsappMessage: i18nText,
  announcement: i18nText.nullable(),
  analytics: z.object({
    provider: z.enum(['none', 'ga4', 'plausible']),
    id: z.string(),
  }),
})
export type SiteSettings = z.infer<typeof siteSettingsSchema>
