import type { Metadata } from 'next'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { asc } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, doctors } from '@/lib/db'
import { baseMessages } from '@/i18n/messages'
import { DOCTOR_TEXT_KEYS } from '@/lib/site-text/catalog'
import { SITE_TEXT_UNITS } from '@/lib/site-text/store'
import { EmptyState, PageHeader } from '@/components/admin/ui'
import { itemLabelFor, valuesFor } from '../text/data'
import { saveDoctorProfile } from './actions'
import { DoctorProfileForm, type DoctorFormValues } from './DoctorProfileForm'

export const metadata: Metadata = { title: 'Doctor profile' }
export const instant = false

export default async function DoctorProfilePage() {
  await requireRole('content')
  // The practice has one doctor: the first by sort order, as on the public site.
  const [doctor] = await db.select().from(doctors).orderBy(asc(doctors.sort)).limit(1)
  if (!doctor) {
    return (
      <>
        <PageHeader title="Doctor profile" />
        <EmptyState title="No doctor record yet" description="Run the database setup to create the starter doctor, then edit it here." />
      </>
    )
  }

  const units = DOCTOR_TEXT_KEYS.map((key) => SITE_TEXT_UNITS.get(key)!).filter(Boolean)
  const { initial, originals } = await valuesFor(units)
  const values: DoctorFormValues = {
    name_en: doctor.name.en,
    name_hi: doctor.name.hi ?? '',
    title_en: doctor.title?.en ?? '',
    title_hi: doctor.title?.hi ?? '',
    bio_en: doctor.bio?.en ?? '',
    bio_hi: doctor.bio?.hi ?? '',
    qualifications: doctor.qualifications,
    registration_no: doctor.registration_no ?? '',
    years_experience: doctor.years_experience == null ? '' : String(doctor.years_experience),
    languages: doctor.languages,
    photo_url: doctor.photo_url ?? '',
  }

  return (
    <>
      <PageHeader
        title="Doctor profile"
        description="Shown on the home page and the Doctor page, in English and Hindi. Changes show on the website as soon as you save."
        actions={
          <Link href="/en/doctor" target="_blank" className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink hover:border-green-700">
            View page <ExternalLink className="size-4" aria-hidden />
          </Link>
        }
      />
      <DoctorProfileForm
        action={saveDoctorProfile.bind(null, doctor.id)}
        values={values}
        languageOptions={Object.keys(baseMessages.en.pages.shared.languageNames)}
        units={units.map((unit) => ({ unit, itemLabel: unit.type === 'list' ? itemLabelFor(unit.key) : undefined }))}
        textInitial={initial}
        textOriginals={originals}
      />
    </>
  )
}
