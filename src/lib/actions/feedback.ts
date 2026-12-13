'use server'
import { after } from 'next/server'
import { isLocale, type Locale } from '@/i18n/config'
import { dictionaryFor } from '@/i18n/dictionaries'
import { format } from '@/i18n/translate'
import { count, eq } from 'drizzle-orm'
import { db, appointments, testimonials } from '@/lib/db'
import { errorMessage } from '@/lib/db/errors'
import { withTx } from '@/lib/db/tx'
import { guardPublicForm } from '@/lib/security/guard'
import { getClinic } from '@/lib/settings'
import { env } from '@/lib/env'
import { receptionWhatsapp } from '@/lib/integration-settings'
import { notifyWhatsApp } from '@/lib/notify'
import { pushToStaff } from '@/lib/notify/staff-push'
import { parseFeedback, type FeedbackField } from '@/components/feedback/feedback-input'

export type FeedbackState = {
  ok?: boolean
  error?: string
  fieldErrors?: Partial<Record<FeedbackField, string>>
  /** Changes on every response so the form can reset its captcha or move focus. */
  at?: number
  /** What the thank-you screen needs after a successful submission. */
  result?: { rating: number; publish: boolean; googleReviewUrl: string | null; followUp: boolean }
}

type Brand = 'kesh' | 'derma' | 'both'

/**
 * Post-visit feedback form. Stores a *pending* testimonial that is never published automatically:
 * staff approve it in the admin panel, and only when the patient ticked the publish-consent box
 * (the database enforces this too). Low ratings alert the front desk so someone can follow up.
 */
export async function submitFeedback(_prev: FeedbackState, fd: FormData): Promise<FeedbackState> {
  const rawLocale = fd.get('locale')
  const locale: Locale = isLocale(rawLocale) ? rawLocale : 'en'
  const t = await dictionaryFor(locale)
  const e = t.feedback.form.errors
  const forms = t.common.forms
  const at = Date.now()

  // Honeypot: bots fill every field. Pretend success and store nothing.
  const trap = fd.get('website')
  if (typeof trap === 'string' && trap.trim() !== '') {
    return { ok: true, at, result: { rating: 3, publish: false, googleReviewUrl: null, followUp: false } }
  }

  const parsed = parseFeedback(fd)
  if (!parsed.ok) {
    const fieldErrors: Partial<Record<FeedbackField, string>> = {}
    for (const [key, err] of Object.entries(parsed.errors) as [FeedbackField, { code: string; max?: number }][]) {
      fieldErrors[key] = err.code === 'tooLong' ? format(e.tooLong, { max: err.max ?? 0 }) : err.code === 'rating' ? e.rating : e.displayName
    }
    return { ok: false, error: e.form, fieldErrors, at }
  }
  const input = parsed.data

  const token = fd.get('cf-turnstile-response')
  const blocked = await guardPublicForm('feedback', {
    max: 20,
    windowSeconds: 600,
    turnstileToken: typeof token === 'string' && token ? token : null,
  })
  if (blocked === 'rate_limited') return { ok: false, error: forms.rateLimited, at }
  if (blocked === 'captcha_failed') return { ok: false, error: forms.captchaFailed, at }

  // Link the visit from the ?a=<ref> link the clinic sends after an appointment. Unknown references
  // are ignored: the feedback is still stored, just not linked to a patient record.
  let visit: { id: string; patientId: string; patientName: string | null; brand: Brand } | null = null
  if (input.ref) {
    const data = await db.query.appointments.findFirst({
      columns: { id: true, patient_id: true },
      with: { patient: { columns: { name: true } }, service: { columns: { brand: true } } },
      where: eq(appointments.ref, input.ref),
    })
    if (data) {
      visit = { id: data.id, patientId: data.patient_id, patientName: data.patient?.name ?? null, brand: data.service?.brand ?? 'both' }
    }
  }

  // One feedback per visit: the visit's appointment row is locked while checking and inserting,
  // so two submissions for the same visit cannot both get in.
  let duplicate = false
  try {
    duplicate = await withTx(db, async (t) => {
      if (visit) {
        await t.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, visit.id)).for('update')
        const [linked] = await t.select({ n: count() }).from(testimonials).where(eq(testimonials.appointment_id, visit.id))
        if ((linked?.n ?? 0) > 0) return true
      }
      await t.insert(testimonials).values({
        patient_name: visit?.patientName ?? input.displayName,
        display_name: input.displayName,
        city: input.city || null,
        rating: input.rating,
        body: input.body || null,
        locale,
        brand: visit?.brand ?? 'both',
        source: 'feedback_form',
        status: 'pending',
        publish_consent: input.publish,
        patient_id: visit?.patientId ?? null,
        appointment_id: visit?.id ?? null,
      })
      return false
    })
  } catch (err) {
    console.error('[feedback] insert failed', errorMessage(err))
    return { ok: false, error: forms.genericError, at }
  }
  if (duplicate) return { ok: false, error: e.duplicate, at }

  const followUp = input.rating <= 2
  if (followUp) {
    after(async () => {
      try {
        const clinic = await getClinic()
        const alert = [
          `Low rating (${input.rating}/5) in website feedback from ${input.displayName}${input.city ? `, ${input.city}` : ''}`,
          input.ref ? `visit ${input.ref}${visit ? '' : ' (reference not found)'}` : 'no visit reference',
          input.body ? `"${input.body.replace(/\s+/g, ' ').slice(0, 500)}"` : 'no comment',
          `Please follow up: ${env.siteUrl}/admin/feedback`,
        ].join(' · ')
        await pushToStaff({ kind: 'feedback', title: 'Low rating', body: `${input.rating}/5 from ${input.displayName}${input.ref ? ` · visit ${input.ref}` : ''}`, appointmentId: visit?.id ?? null })
        await notifyWhatsApp((await receptionWhatsapp()) ?? clinic.whatsapp, 'staff_alert', [alert.slice(0, 900)], {
          appointmentId: visit?.id ?? null,
        })
      } catch (err) {
        console.error('[feedback] staff alert failed', err)
      }
    })
  }

  const googleReviewUrl = input.rating >= 4 ? (await getClinic()).googleReviewUrl || null : null
  return { ok: true, at, result: { rating: input.rating, publish: input.publish, googleReviewUrl, followUp } }
}
