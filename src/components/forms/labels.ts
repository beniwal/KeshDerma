import type { Dictionary } from '@/i18n/dictionaries'

/** The strings the enquiry form needs, picked on the server and passed to the client component. */
export function enquiryLabels(t: Dictionary) {
  const f = t.common.forms
  const e = t.pages.enquiry
  return {
    title: e.title,
    lead: e.lead,
    name: f.name,
    namePlaceholder: e.namePlaceholder,
    phone: f.phone,
    phoneHint: f.phoneHint,
    phonePlaceholder: e.phonePlaceholder,
    concern: f.concern,
    concernOptions: t.common.enquiry.concernOptions,
    selectPlaceholder: e.selectPlaceholder,
    preferredTime: f.preferredTime,
    times: e.times,
    message: e.messageLabel,
    messagePlaceholder: e.messagePlaceholder,
    consent: f.consent,
    privacyLink: e.privacyLink,
    submit: e.submit,
    submitMessage: e.submitMessage,
    sending: f.sending,
    successTitle: e.successTitle,
    another: e.another,
    confidential: e.confidential,
    honeypot: e.honeypot,
    external: t.common.a11y.external,
  }
}

export type EnquiryLabels = ReturnType<typeof enquiryLabels>
