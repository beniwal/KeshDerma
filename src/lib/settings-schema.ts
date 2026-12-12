import { z } from 'zod'

export const i18nText = z.object({ en: z.string(), hi: z.string().optional() })
export type I18nText = z.infer<typeof i18nText>

/** A web link shown on public pages. z.url() alone also accepts javascript: and data: URLs. */
const webUrl = z.url({ protocol: /^https?$/ })
const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

/**
 * A place patients are sent to outside the online consultation: the partner hospital where
 * in-person therapies are given, and the store that supplies prescribed medicines.
 */
export const partnerSchema = z.object({
  name: z.string().min(2),
  role: i18nText,
  address: i18nText,
  note: i18nText.optional(),
  phone: z.union([z.string().regex(/^\+[1-9]\d{7,14}$/), z.literal('')]).default(''),
  whatsapp: z.union([z.string().regex(/^\+[1-9]\d{7,14}$/), z.literal('')]).default(''),
  mapUrl: z.union([webUrl, z.literal('')]).default(''),
})
export type Partner = z.infer<typeof partnerSchema>

export const DEFAULT_PARTNERS = {
  hospital: {
    name: 'Vrikshakalpa Ayurveda & Panchkarma Center',
    role: { en: 'Panchakarma and in-person treatments', hi: 'पंचकर्म और प्रत्यक्ष (इन-पर्सन) उपचार' },
    address: {
      en: 'E 1/12, 1st Floor, Main Market Road, Malviya Nagar, New Delhi 110017',
      hi: 'ई 1/12, पहली मंज़िल, मेन मार्केट रोड, मालवीय नगर, नई दिल्ली 110017',
    },
    note: {
      en: 'CGHS, CAPF and Mediclaim: cashless and reimbursement facility.',
      hi: 'सीजीएचएस, सीएपीएफ और मेडिक्लेम: कैशलेस और रीइंबर्समेंट सुविधा।',
    },
    phone: '',
    whatsapp: '',
    mapUrl: 'https://maps.app.goo.gl/Kqse7oWgLnHwNEd49',
  },
  pharmacy: {
    name: 'Shri Radha Govind Kerala Ayurvedic',
    role: { en: 'Stockist for prescribed medicines', hi: 'लिखी गई दवाओं के स्टॉकिस्ट' },
    address: {
      en: '17, Ganesh Colony, opposite NIA Hospital Gate No. 3, Brahmpuri Road, Jaipur',
      hi: '17, गणेश कॉलोनी, एनआईए अस्पताल गेट नं. 3 के सामने, ब्रह्मपुरी रोड, जयपुर',
    },
    phone: '+919667608007',
    whatsapp: '+919667608007',
    mapUrl: 'https://maps.apple/p/U~LH.TGKuaZ1ZE',
  },
} satisfies { hospital: z.input<typeof partnerSchema>; pharmacy: z.input<typeof partnerSchema> }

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
  /**
   * Consultations are online only: there is no clinic to visit, so pages show how to consult
   * online and where treatments and medicines are available, instead of an address and a map.
   */
  onlineOnly: z.boolean().default(true),
  partners: z.object({ hospital: partnerSchema, pharmacy: partnerSchema }).default(DEFAULT_PARTNERS),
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
  /** Search engine verification codes and the site-wide keywords meta tag. */
  seo: z
    .object({
      googleVerification: z.string().max(200).default(''),
      bingVerification: z.string().max(200).default(''),
      keywords: z.object({ en: z.string().max(1000), hi: z.string().max(1000).optional() }).default({ en: '' }),
    })
    .default({ googleVerification: '', bingVerification: '', keywords: { en: '' } }),
})
export type SiteSettings = z.infer<typeof siteSettingsSchema>
