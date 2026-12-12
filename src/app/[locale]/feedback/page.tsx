import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href, type Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { pageMetadata } from '@/lib/seo/metadata'
import { getClinic } from '@/lib/settings'
import { getTurnstileSiteKey } from '@/lib/integration-settings'
import { telLink, waLink } from '@/lib/phone'
import { LeafDivider } from '@/components/ui/primitives'
import { BotanicalSprig } from '@/components/ui/brand'
import { FeedbackForm, type FeedbackFormLabels } from '@/components/feedback/FeedbackForm'
import { normalizeRef } from '@/components/feedback/feedback-input'

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getDictionary()])
  const f = t.feedback.form
  return pageMetadata({ locale, path: '/feedback', title: f.metaTitle, description: f.metaDescription, noindex: true })
}

function formLabels(t: Dictionary): FeedbackFormLabels {
  const f = t.feedback.form
  return {
    visitRef: f.visitRef,
    ratingLegend: f.ratingLegend,
    ratingWords: f.ratingWords,
    ratingOption: f.ratingOption,
    comment: f.comment,
    commentHint: f.commentHint,
    displayName: f.displayName,
    displayNameHint: f.displayNameHint,
    city: f.city,
    consent: f.consent,
    consentHint: f.consentHint,
    submit: f.submit,
    sending: f.sending,
    privacy: f.privacy,
    thanksTitle: f.thanksTitle,
    thanksBody: f.thanksBody,
    thanksPublish: f.thanksPublish,
    thanksPrivate: f.thanksPrivate,
    thanksSorry: f.thanksSorry,
    thanksFollowUp: f.thanksFollowUp,
    thanksContact: f.thanksContact,
    googleInvite: f.googleInvite,
    googleCta: f.googleCta,
    backHome: f.backHome,
  }
}

type FormProps = Omit<Parameters<typeof FeedbackForm>[0], 'appointmentRef'>

/** Reads ?a=<appointment ref> at request time; the static shell renders the same form without it. */
async function FormWithVisit({ searchParams, ...props }: FormProps & { searchParams: PageProps<'/[locale]/feedback'>['searchParams'] }) {
  const sp = await searchParams
  const raw = Array.isArray(sp.a) ? sp.a[0] : sp.a
  return <FeedbackForm {...props} appointmentRef={normalizeRef(raw)} />
}

export default async function FeedbackPage({ searchParams }: PageProps<'/[locale]/feedback'>) {
  const [locale, t, clinic, turnstileSiteKey] = await Promise.all([getLocale(), getDictionary(), getClinic(), getTurnstileSiteKey()])
  const f = t.feedback.form
  const props: FormProps = {
    locale: locale as Locale,
    labels: formLabels(t),
    turnstileSiteKey,
    homeHref: href(locale),
    contact: {
      whatsappHref: waLink(clinic.whatsapp),
      whatsappLabel: t.common.cta.whatsapp,
      callHref: telLink(clinic.phone),
      callLabel: t.common.cta.call,
    },
  }

  return (
    <section className="relative overflow-hidden bg-[linear-gradient(180deg,var(--color-cream)_0%,var(--color-ivory)_55%)]">
      <BotanicalSprig className="absolute -top-20 -right-16 hidden h-80 rotate-[200deg] text-green-700/10 md:block" />
      <div className="kd-container relative py-12 md:py-20">
        <div className="mx-auto max-w-2xl">
          <header className="mb-8 text-center md:mb-10">
            <p className="kd-eyebrow mb-4 text-gold-700">{f.eyebrow}</p>
            <h1 className="text-[2.4rem] leading-[1.06] font-medium text-green-950 sm:text-5xl">{f.title}</h1>
            <LeafDivider className="mt-6 justify-center" />
            <p className="mx-auto mt-5 max-w-lg text-[1.05rem] leading-relaxed text-muted">{f.lead}</p>
          </header>
          <div className="rounded-[var(--radius-card)] border border-line bg-paper p-6 shadow-soft sm:p-9 md:p-11">
            <Suspense fallback={<FeedbackForm {...props} appointmentRef={null} />}>
              <FormWithVisit {...props} searchParams={searchParams} />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  )
}
