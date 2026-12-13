'use server'
import { randomUUID } from 'node:crypto'
import { after } from 'next/server'
import { isLocale, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { db, enquiries } from '@/lib/db'
import { errorMessage } from '@/lib/db/errors'
import { guardPublicForm } from '@/lib/security/guard'
import { getClinic } from '@/lib/settings'
import { env } from '@/lib/env'
import { receptionWhatsapp } from '@/lib/integration-settings'
import { receptionEmail } from '@/lib/email-settings'
import { formatPhone } from '@/lib/format'
import { notifyEmail, notifyWhatsApp } from '@/lib/notify'
import { pushToStaff } from '@/lib/notify/staff-push'
import { emailLayout } from '@/lib/notify/email'
import {
  cleanSourcePage,
  oneLine,
  parseEnquiry,
  type EnquiryErrorCode,
  type EnquiryField,
  type EnquiryInput,
} from '@/components/forms/enquiry-schema'

export type EnquiryState = {
  ok?: boolean
  message?: string
  error?: string
  fieldErrors?: Partial<Record<EnquiryField, string>>
  /** Changes on every response so the form can reset its captcha or focus the first error. */
  at?: number
}

// Staff-facing labels (alerts are always in English).
const CONCERN_EN: Record<EnquiryInput['concern'], string> = {
  hair: 'Hair / scalp',
  skin: 'Skin',
  both: 'Hair and skin',
  other: 'Other',
}
const TIME_EN: Record<EnquiryInput['preferredTime'], string> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  anytime: 'any time',
}

/**
 * Public "request a call back" form: validate, rate-limit and captcha-check, store the enquiry,
 * then alert the front desk on WhatsApp (and email when configured) after the response is sent.
 */
export async function submitEnquiry(_prev: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const rawLocale = fd.get('locale')
  const locale: Locale = isLocale(rawLocale) ? rawLocale : 'en'
  const t = await dictionaryFor(locale)
  const f = t.common.forms

  // Honeypot: bots fill every field. Pretend success and store nothing.
  const trap = fd.get('website')
  if (typeof trap === 'string' && trap.trim() !== '') {
    return { ok: true, message: t.common.enquiry.success, at: Date.now() }
  }

  const parsed = parseEnquiry(fd)
  if (!parsed.ok) {
    const text: Record<EnquiryErrorCode, string> = {
      required: f.required,
      invalidPhone: f.invalidPhone,
      consentRequired: f.consentRequired,
      tooLong: t.pages.enquiry.tooLong,
    }
    const fieldErrors: Partial<Record<EnquiryField, string>> = {}
    for (const [k, code] of Object.entries(parsed.errors) as [EnquiryField, EnquiryErrorCode][]) fieldErrors[k] = text[code]
    return { ok: false, error: t.pages.enquiry.checkFields, fieldErrors, at: Date.now() }
  }

  const token = fd.get('turnstileToken')
  const blocked = await guardPublicForm('enquiry', { max: 20, windowSeconds: 600, turnstileToken: typeof token === 'string' ? token : null })
  if (blocked === 'rate_limited') return { ok: false, error: f.rateLimited, at: Date.now() }
  if (blocked === 'captcha_failed') return { ok: false, error: f.captchaFailed, at: Date.now() }

  const data = parsed.data
  const source = cleanSourcePage(fd.get('source'))
  const row = { id: randomUUID() }
  try {
    await db.insert(enquiries).values({
      id: row.id,
      name: data.name,
      phone: data.phone,
      concern: data.concern,
      message: data.message,
      preferred_time: data.preferredTime,
      source_page: source,
      consent: true,
      locale,
    })
  } catch (err) {
    console.error('[enquiry] insert failed', errorMessage(err))
    return { ok: false, error: f.genericError, at: Date.now() }
  }

  after(async () => {
    try {
      const clinic = await getClinic()
      const summary = oneLine(
        [
          `New call-back request: ${data.name} (${formatPhone(data.phone)})`,
          CONCERN_EN[data.concern],
          `call ${TIME_EN[data.preferredTime]}`,
          `${locale === 'hi' ? 'Hindi' : 'English'}`,
          source ? `from ${source}` : null,
          data.message ? `"${data.message}"` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        900,
      )
      await pushToStaff({ kind: 'enquiry', body: `${data.name} · ${CONCERN_EN[data.concern]} · call ${TIME_EN[data.preferredTime]}`, enquiryId: row.id })
      await notifyWhatsApp((await receptionWhatsapp()) ?? clinic.whatsapp, 'staff_alert', [summary])
      const reception = await receptionEmail()
      if (reception) {
        const adminUrl = `${env.siteUrl}/admin/enquiries/${row.id}`
        const { html, text } = emailLayout({
          preheader: `Call-back request from ${data.name}`,
          heading: 'New call-back request',
          intro: `${data.name} asked the clinic to call back.`,
          rows: [
            ['Name', data.name],
            ['Mobile', formatPhone(data.phone)],
            ['Concern', CONCERN_EN[data.concern]],
            ['Preferred time', TIME_EN[data.preferredTime]],
            ['Language', locale === 'hi' ? 'Hindi' : 'English'],
            ['Page', source ?? '—'],
            ['Message', data.message ?? '—'],
          ],
          cta: { label: 'Open in admin', url: adminUrl },
          footer: `${clinic.name} · website enquiry alert`,
          siteUrl: env.siteUrl,
        })
        await notifyEmail(reception, 'staff_enquiry', {
          subject: `[KeshDerma] Call-back request: ${data.name}`,
          html,
          text,
        })
      }
    } catch (err) {
      console.error('[enquiry] staff notification failed', err)
    }
  })

  return { ok: true, message: t.common.enquiry.success, at: Date.now() }
}
