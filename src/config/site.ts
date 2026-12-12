/**
 * Seed defaults for clinic facts. The live values are stored in the `settings` table and edited
 * in Admin → Settings; these defaults are used only when a setting row is missing.
 *
 * PLACEHOLDER values are marked with "TODO(client)". Replace them via the admin panel before launch.
 */
import { DEFAULT_PARTNERS, partnerSchema, type ClinicSettings, type BookingSettings, type SiteSettings } from '@/lib/settings-schema'

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')

export const defaultClinic: ClinicSettings = {
  name: 'KeshDerma Clinic',
  legalName: 'KeshDerma Clinic', // TODO(client): registered business name for invoices
  tagline: { en: 'Complete Hair & Skin Care with Ayurveda', hi: 'केश और त्वचा की सम्पूर्ण आयुर्वेदिक देखभाल' },
  doctorName: { en: 'Dr. Devendra Singh', hi: 'डॉ. देवेंद्र सिंह' },
  phone: '+919667112306',
  whatsapp: '+919667112306',
  email: 'care@keshderma.example', // TODO(client)
  address: {
    line1: 'Clinic address line 1', // TODO(client)
    line2: '',
    city: 'Your City', // TODO(client): used in "Acne treatment in {city}" titles
    state: 'Rajasthan', // TODO(client)
    stateCode: '08', // GST state code, TODO(client)
    pincode: '000000',
    country: 'IN',
  },
  geo: { lat: 26.9124, lng: 75.7873 }, // TODO(client)
  mapUrl: 'https://maps.google.com/?q=KeshDerma+Clinic',
  googlePlaceId: '',
  googleReviewUrl: '',
  gstin: '', // TODO(client): leave empty if not GST-registered
  hours: [
    { days: { en: 'Monday – Saturday', hi: 'सोमवार – शनिवार' }, open: '10:00', close: '13:30' },
    { days: { en: 'Monday – Saturday', hi: 'सोमवार – शनिवार' }, open: '17:00', close: '20:00' },
    { days: { en: 'Sunday', hi: 'रविवार' }, open: null, close: null },
  ],
  social: { instagram: '', facebook: '', youtube: '' },
  stats: { years: 12, patients: 8000, treatments: 25 }, // TODO(client): verify figures
  onlineOnly: true,
  partners: { hospital: partnerSchema.parse(DEFAULT_PARTNERS.hospital), pharmacy: partnerSchema.parse(DEFAULT_PARTNERS.pharmacy) },
}

export const defaultBooking: BookingSettings = {
  holdMinutes: 10,
  cancelCutoffHours: 4,
  rescheduleCutoffHours: 4,
  fullRefundBeforeHours: 24,
  lateCancelRefundPercent: 50,
  reminderHoursBefore: [24, 2],
}

export const defaultSite: SiteSettings = {
  whatsappMessage: {
    en: 'Hello KeshDerma Clinic, I would like to know more about a consultation.',
    hi: 'नमस्ते केशडर्मा क्लिनिक, मैं परामर्श के बारे में जानकारी चाहता/चाहती हूँ।',
  },
  announcement: null,
  analytics: { provider: 'none', id: '' },
  seo: {
    googleVerification: '',
    bingVerification: '',
    keywords: {
      en: 'ayurvedic doctor online, online ayurvedic consultation, ayurvedic hair and skin clinic, ayurvedic treatment for hair fall, ayurvedic skin specialist, ayurvedic dermatologist India',
      hi: 'ऑनलाइन आयुर्वेदिक डॉक्टर, आयुर्वेदिक परामर्श, बाल झड़ने का आयुर्वेदिक इलाज, त्वचा रोग का आयुर्वेदिक इलाज, आयुर्वेदिक त्वचा विशेषज्ञ',
    },
  },
}
