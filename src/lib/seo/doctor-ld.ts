import { SITE_URL } from '@/config/site'
import type { Locale } from '@/i18n/config'
import type { DoctorRow } from '@/lib/data/clinic'
import type { ClinicSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { isRealRegistration } from '@/components/marketing/links'
import { localizedUrl } from './metadata'
import { physicianLd } from './jsonld'

/** The clinic's doctor as a schema.org Physician (shared by the home and doctor pages). */
export function doctorLd(doctor: DoctorRow, clinic: ClinicSettings, locale: Locale) {
  const title = doctor.title ? tx(doctor.title, locale) : ''
  const bio = doctor.bio ? tx(doctor.bio, locale) : ''
  return physicianLd({
    name: tx(doctor.name, locale),
    url: localizedUrl(locale, '/doctor'),
    // Uploaded photos are stored as site paths (/uploads/...); structured data needs absolute URLs.
    image: doctor.photo_url ? new URL(doctor.photo_url, SITE_URL).href : null,
    qualifications: doctor.qualifications,
    description: bio.split(/\n{2,}/)[0]?.trim() || title,
    jobTitle: title || undefined,
    languages: doctor.languages,
    registration: isRealRegistration(doctor.registration_no) ? doctor.registration_no : null,
    sameAs: Object.values(clinic.social).filter(Boolean),
  })
}
