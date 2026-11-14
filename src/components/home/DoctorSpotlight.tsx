import { CalendarDays, Languages } from 'lucide-react'
import { href, type Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { tx } from '@/lib/i18n-text'
import { formatNumber } from '@/lib/format'
import type { DoctorRow } from '@/lib/data/clinic'
import type { ClinicSettings } from '@/lib/settings-schema'
import { Eyebrow, LeafDivider, PillBadge, Section } from '@/components/ui/primitives'
import { ButtonLink } from '@/components/ui/Button'
import { DoctorPortrait } from '@/components/marketing/DoctorPortrait'
import { StatsBar } from '@/components/marketing/StatsBar'
import { bookHref } from '@/components/marketing/links'

/** Doctor profile teaser with credibility numbers and links to the profile and booking. */
export function DoctorSpotlight({
  locale,
  t,
  doctor,
  clinic,
}: {
  locale: Locale
  t: Dictionary
  doctor: DoctorRow | null
  clinic: ClinicSettings
}) {
  const d = t.home.doctor
  const s = t.pages.shared
  const name = doctor ? tx(doctor.name, locale) : tx(clinic.doctorName, locale)
  const title = doctor ? tx(doctor.title, locale) : ''
  const bio = doctor ? tx(doctor.bio, locale) : ''
  const years = doctor?.years_experience ?? clinic.stats.years
  const languages = (doctor?.languages ?? []).map((l) => s.languageNames[l as keyof typeof s.languageNames] ?? l)
  const stats = [
    years > 0 && { value: `${formatNumber(years, locale)}+`, label: s.stats.years },
    clinic.stats.patients > 0 && { value: `${formatNumber(clinic.stats.patients, locale)}+`, label: s.stats.patients },
    clinic.stats.treatments > 0 && { value: `${formatNumber(clinic.stats.treatments, locale)}+`, label: s.stats.treatments },
  ].filter(Boolean) as { value: string; label: string }[]

  return (
    <Section id="doctor" className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute top-10 -left-40 size-[28rem] rounded-full bg-green-50 blur-3xl" />
      <div className="relative grid items-center gap-10 md:gap-14 lg:grid-cols-12">
        <div className="mx-auto w-full max-w-[19rem] sm:max-w-sm lg:col-span-5 lg:max-w-none lg:pr-6">
          <DoctorPortrait name={name} photoUrl={doctor?.photo_url} caption={s.doctorFallback} />
        </div>
        <div className="lg:col-span-7">
          <Eyebrow>{d.eyebrow}</Eyebrow>
          <h2 className="mt-3 text-[2.4rem] leading-[1.05] font-medium text-green-950 sm:text-5xl md:text-[3.4rem]">{name}</h2>
          {title && <p className="mt-3 text-[1.05rem] font-semibold text-gold-700">{title}</p>}
          <LeafDivider className="mt-5" />
          {bio && <p className="mt-5 max-w-2xl text-[1.05rem] leading-relaxed text-muted">{bio}</p>}
          {(doctor?.qualifications.length ?? 0) > 0 && (
            <ul className="mt-6 flex flex-wrap gap-2" aria-label={t.pages.doctor.qualifications}>
              {doctor!.qualifications.map((q) => (
                <li key={q}>
                  <PillBadge tone="green" className="normal-case tracking-[0.06em]">
                    {q}
                  </PillBadge>
                </li>
              ))}
            </ul>
          )}
          {languages.length > 0 && (
            <p className="mt-4 flex items-center gap-2 text-[0.95rem] text-ink/75">
              <Languages aria-hidden className="size-4 text-gold-700" />
              {d.languages}: {languages.join(', ')}
            </p>
          )}
          <StatsBar items={stats} className="mt-8" />
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={href(locale, '/doctor')} variant="outline" arrow>
              {d.meet}
            </ButtonLink>
            <ButtonLink href={bookHref(locale)} icon={<CalendarDays aria-hidden className="size-4" />}>
              {d.book}
            </ButtonLink>
          </div>
        </div>
      </div>
    </Section>
  )
}
