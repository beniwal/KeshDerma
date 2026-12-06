import type { Metadata } from 'next'
import { Award, BadgeCheck, BookOpen, CalendarDays, GraduationCap, IdCard, Languages, Microscope, Quote } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { SITE_URL } from '@/config/site'
import { getClinic, getSiteSettings } from '@/lib/settings'
import { getPrimaryDoctor } from '@/lib/data/clinic'
import { tx } from '@/lib/i18n-text'
import { formatNumber } from '@/lib/format'
import { postnominals } from '@/lib/postnominals'
import { waLink } from '@/lib/phone'
import { localizedUrl, pageMetadata, placeOf, withCity } from '@/lib/seo/metadata'
import { JsonLd, physicianLd } from '@/lib/seo/jsonld'
import { ButtonLink } from '@/components/ui/Button'
import { DashList, Eyebrow, LeafDivider, PillBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { BotanicalSprig } from '@/components/ui/brand'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { TestimonialsSection } from '@/components/feedback/TestimonialsSection'
import { Breadcrumbs } from '@/components/marketing/Breadcrumbs'
import { DoctorPortrait } from '@/components/marketing/DoctorPortrait'
import { StatsBar } from '@/components/marketing/StatsBar'
import { CtaBand } from '@/components/marketing/CtaBand'
import { bookHref, isRealRegistration } from '@/components/marketing/links'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t, clinic, doctor] = await Promise.all([getLocale(), getDictionary(), getClinic(), getPrimaryDoctor()])
  const m = t.pages.doctor.meta
  const name = doctor ? tx(doctor.name, locale) : tx(clinic.doctorName, locale)
  const title = doctor ? tx(doctor.title, locale) : ''
  const vars = { doctor: name, title }
  return pageMetadata({
    locale,
    path: '/doctor',
    title: withCity(format(m.title, vars), placeOf(clinic)),
    description: withCity(format(m.description, vars), placeOf(clinic)).replace(/,\s*,/g, ','),
    image: doctor?.photo_url ?? null,
  })
}

export default async function DoctorPage() {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const [clinic, site, doctor] = await Promise.all([getClinic(), getSiteSettings(), getPrimaryDoctor()])
  const p = t.pages.doctor
  const shared = t.pages.shared
  const name = doctor ? tx(doctor.name, locale) : tx(clinic.doctorName, locale)
  const title = doctor ? tx(doctor.title, locale) : ''
  const bio = doctor ? tx(doctor.bio, locale) : ''
  const degrees = postnominals(doctor?.qualifications ?? [])
  const years = doctor?.years_experience ?? null
  const languages = (doctor?.languages ?? []).map((l) => shared.languageNames[l as keyof typeof shared.languageNames] ?? l)
  const registration = isRealRegistration(doctor?.registration_no) ? doctor!.registration_no : null
  const stats = [
    (years ?? clinic.stats.years) > 0 && { value: `${formatNumber(years ?? clinic.stats.years, locale)}+`, label: shared.stats.years },
    clinic.stats.patients > 0 && { value: `${formatNumber(clinic.stats.patients, locale)}+`, label: shared.stats.patients },
    clinic.stats.treatments > 0 && { value: `${formatNumber(clinic.stats.treatments, locale)}+`, label: shared.stats.treatments },
  ].filter(Boolean) as { value: string; label: string }[]
  const bioParas = bio.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean)

  return (
    <>
      {doctor && (
        <JsonLd
          data={physicianLd({
            name,
            url: localizedUrl(locale, '/doctor'),
            // Uploaded photos are stored as site paths (/uploads/...); structured data needs absolute URLs.
            image: doctor.photo_url ? new URL(doctor.photo_url, SITE_URL).href : null,
            qualifications: doctor.qualifications,
            description: bio || title,
          })}
        />
      )}

      <section className="relative overflow-hidden border-b border-line/70 bg-[linear-gradient(180deg,var(--color-green-50)_0%,var(--color-ivory)_100%)]">
        <BotanicalSprig className="absolute -top-24 -left-16 h-64 -rotate-[150deg] text-green-700/10" />
        <div className="kd-container relative pt-6 pb-14 md:pb-20">
          <Breadcrumbs locale={locale} items={[{ name: t.common.nav.doctor, path: '/doctor' }]} homeLabel={shared.home} label={shared.breadcrumb} />
          <div className="mt-8 grid items-center gap-10 md:mt-12 lg:grid-cols-12 lg:gap-14">
            <div className="mx-auto w-full max-w-[18rem] sm:max-w-sm lg:col-span-5 lg:max-w-none">
              <DoctorPortrait name={name} photoUrl={doctor?.photo_url} caption={shared.doctorFallback} priority />
            </div>
            <div className="lg:col-span-7">
              <Eyebrow>{p.eyebrow}</Eyebrow>
              <h1 className="mt-3 text-[2.6rem] leading-[1.04] font-medium text-green-950 sm:text-5xl md:text-[3.6rem]">{name}</h1>
              {degrees && <p className="mt-2 text-[1.1rem] font-medium tracking-wide text-green-900">{degrees}</p>}
              {title && <p className="mt-2 text-[1.1rem] font-semibold text-gold-700">{title}</p>}
              {doctor && <p className="mt-1 font-medium text-ink/80">{p.position}</p>}
              {years != null && years > 0 && (
                <p className="mt-1 text-muted">
                  {format(p.experience, { count: formatNumber(years, locale) })}
                  {doctor && <> · {p.teaching}</>}
                </p>
              )}
              <LeafDivider className="mt-6" />

              {doctor ? (
                <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                  {doctor.qualifications.length > 0 && (
                    <Fact icon={GraduationCap} label={p.qualifications} className="sm:col-span-2">
                      <ul className="mt-1 flex flex-wrap gap-2">
                        {doctor.qualifications.map((q) => (
                          <li key={q}>
                            <PillBadge tone="green" className="normal-case tracking-[0.06em]">
                              {q}
                            </PillBadge>
                          </li>
                        ))}
                      </ul>
                    </Fact>
                  )}
                  {languages.length > 0 && (
                    <Fact icon={Languages} label={p.languages}>
                      {languages.join(', ')}
                    </Fact>
                  )}
                  {registration && (
                    <Fact icon={IdCard} label={p.registration}>
                      <span className="tabular-nums">{registration}</span>
                    </Fact>
                  )}
                </dl>
              ) : (
                <p className="mt-6 text-muted">{p.unavailable}</p>
              )}

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <ButtonLink href={bookHref(locale)} size="lg" icon={<CalendarDays aria-hidden className="size-[18px]" />}>
                  {p.book}
                </ButtonLink>
                <ButtonLink
                  href={waLink(clinic.whatsapp, tx(site.whatsappMessage, locale))}
                  variant="light"
                  size="lg"
                  icon={<WhatsAppIcon size={19} className="text-[#1fa855]" />}
                >
                  {shared.cta.whatsapp}
                </ButtonLink>
              </div>
            </div>
          </div>
        </div>
      </section>

      {stats.length > 0 && (
        <div className="kd-container -mt-px pt-12 md:pt-16">
          <StatsBar items={stats} />
        </div>
      )}

      <Section id="about-doctor">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-7">
            <SectionHeading title={p.aboutTitle} divider />
            <div className="kd-prose mt-6 text-ink/85">
              {(bioParas.length ? bioParas : [p.unavailable]).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>
          <aside className="lg:col-span-5">
            <div className="rounded-[var(--radius-card)] border border-line bg-paper p-7 md:p-8">
              <p className="kd-eyebrow flex items-center gap-2 text-green-700">
                <BadgeCheck aria-hidden className="size-4" />
                {p.focusTitle}
              </p>
              <hr className="my-6 border-line" />
              <DashList items={p.focus} />
              <p className="mt-6 border-t border-line pt-5 text-[0.92rem] leading-relaxed text-muted">{p.focusNote}</p>
            </div>
          </aside>
        </div>
      </Section>

      {doctor && (
        <Section tint="cream" id="credentials">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-6">
              <h2 className="flex items-center gap-3 text-[1.9rem] font-medium text-green-950 md:text-[2.2rem]">
                <GraduationCap aria-hidden className="size-7 text-gold-700" strokeWidth={1.6} />
                {p.educationTitle}
              </h2>
              <ol className="mt-6 space-y-4">
                {p.education.map((e) => (
                  <li key={e.degree} className="rounded-[var(--radius-card)] border border-line bg-paper p-6">
                    <h3 className="text-[1.08rem] font-semibold text-ink">{e.degree}</h3>
                    <p className="mt-1 font-medium text-green-800">{e.place}</p>
                    <p className="mt-2 text-[0.92rem] leading-relaxed text-muted">{e.detail}</p>
                  </li>
                ))}
              </ol>

              <h2 className="mt-12 flex items-center gap-3 text-[1.9rem] font-medium text-green-950 md:text-[2.2rem]">
                <Award aria-hidden className="size-7 text-gold-700" strokeWidth={1.6} />
                {p.awardsTitle}
              </h2>
              <ul className="mt-6 space-y-3">
                {p.awards.map((a) => (
                  <li key={a} className="rounded-[var(--radius-card)] border border-gold-200 bg-gold-50 p-5 leading-relaxed text-ink/85">
                    {a}
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <h2 className="flex items-center gap-3 text-[1.9rem] font-medium text-green-950 md:text-[2.2rem]">
                <BookOpen aria-hidden className="size-7 text-gold-700" strokeWidth={1.6} />
                {p.researchTitle}
              </h2>
              <ul className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                {p.research.map((r) => (
                  <li key={r.label} className="rounded-[var(--radius-card)] border border-line bg-paper p-6">
                    <span className="kd-numeral text-4xl text-gold-600">{formatNumber(Number(r.value), locale)}</span>
                    <p className="mt-3 text-[0.92rem] leading-relaxed text-muted">{r.label}</p>
                  </li>
                ))}
              </ul>

              <h2 className="mt-12 flex items-center gap-3 text-[1.9rem] font-medium text-green-950 md:text-[2.2rem]">
                <Microscope aria-hidden className="size-7 text-gold-700" strokeWidth={1.6} />
                {p.interestsTitle}
              </h2>
              <ul className="mt-6 flex flex-wrap gap-2">
                {p.interests.map((i) => (
                  <li key={i}>
                    <PillBadge tone="green" className="normal-case tracking-[0.04em]">
                      {i}
                    </PillBadge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Section>
      )}

      <Section tint="kesh" id="philosophy" className="relative overflow-hidden">
        <BotanicalSprig className="absolute -right-10 -bottom-24 hidden h-[28rem] rotate-[20deg] text-green-700/10 md:block" />
        <div className="relative grid gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <SectionHeading title={p.philosophyTitle} brand="kesh" />
          </div>
          <div className="lg:col-span-7">
            <figure>
              <Quote aria-hidden className="size-9 text-gold-500" strokeWidth={1.4} />
              <blockquote className="mt-4 font-display text-[1.75rem] leading-snug text-green-900 md:text-[2.1rem]">
                <p className={locale === 'en' ? 'italic' : undefined}>{p.philosophyQuote}</p>
              </blockquote>
              <figcaption className="mt-4 text-sm font-semibold text-gold-700">— {name}</figcaption>
            </figure>
            <div className="mt-8 space-y-4 leading-relaxed text-ink/80">
              {p.philosophy.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section id="online-consultation">
        <SectionHeading eyebrow={shared.process.eyebrow} title={p.expectTitle} />
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 md:mt-12">
          {p.expect.map((step, i) => (
            <li key={step.title} className="rounded-[var(--radius-card)] border border-line bg-paper p-6">
              <span className="kd-numeral text-4xl text-gold-600">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-5 text-[1.1rem] font-semibold text-ink">{step.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <TestimonialsSection limit={6} />

      <CtaBand bookLabel={p.book} />
    </>
  )
}

function Fact({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon: typeof GraduationCap
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <dt className="flex items-center gap-2 text-[0.8rem] font-semibold tracking-[0.04em] text-muted">
        <Icon aria-hidden className="size-4 text-gold-700" />
        {label}
      </dt>
      <dd className="mt-1.5 font-medium text-ink">{children}</dd>
    </div>
  )
}
