'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { isLocale, type Locale } from '@/i18n/config'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { getBookingSettingsFresh } from '@/lib/settings'
import { appointmentIdForToken } from '@/lib/booking/tokens'
import { loadAppointment } from '@/lib/booking/notices'
import { canPatientCancel, canPatientReschedule } from '@/lib/booking/policy'
import { cancelAppointment, rescheduleAppointment } from '@/lib/booking/lifecycle'
import type { ManageFormState } from '@/lib/booking/form-types'

const fail = (error: ManageFormState['error']): ManageFormState => ({ ok: false, error, at: Date.now() })

async function resolve(token: string) {
  const allowed = await rateLimit('manage-action', await clientIp(), 12, 600)
  if (!allowed) return { error: 'rateLimited' as const }
  const id = await appointmentIdForToken(token)
  const ctx = id ? await loadAppointment(id) : null
  if (!ctx) return { error: 'notFound' as const }
  return { ctx }
}

/** Patient reschedule from the manage link. Same token keeps working afterwards. */
export async function rescheduleByToken(localeArg: Locale, token: string, _prev: ManageFormState, fd: FormData): Promise<ManageFormState> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const start = z.iso.datetime().safeParse(fd.get('start'))
  if (!start.success) return fail('slotTaken')
  const r = await resolve(token)
  if ('error' in r) return fail(r.error)
  const settings = await getBookingSettingsFresh()
  if (!canPatientReschedule(r.ctx.appt, new Date(), settings)) return fail('cutoff')
  const res = await rescheduleAppointment(r.ctx.appt.id, start.data)
  if (!res.ok) return fail(res.error === 'slot_taken' ? 'slotTaken' : res.error === 'not_found' ? 'notFound' : 'cutoff')
  redirect(`/${locale}/appointment/${token}?done=moved`)
}

/** Patient cancellation from the manage link, with the policy refund. */
export async function cancelByToken(localeArg: Locale, token: string, _prev: ManageFormState, fd: FormData): Promise<ManageFormState> {
  const locale: Locale = isLocale(localeArg) ? localeArg : 'en'
  const r = await resolve(token)
  if ('error' in r) return fail(r.error)
  const settings = await getBookingSettingsFresh()
  if (!canPatientCancel(r.ctx.appt, new Date(), settings)) return fail('cutoff')
  const reasonRaw = fd.get('reason')
  const reason = typeof reasonRaw === 'string' ? reasonRaw.trim().slice(0, 200) : ''
  const res = await cancelAppointment(r.ctx.appt.id, 'patient', reason || 'Cancelled by patient online')
  if (!res.ok) return fail(res.error === 'not_found' ? 'notFound' : 'cutoff')
  redirect(`/${locale}/appointment/${token}?done=cancelled${res.refundedPaise > 0 ? `&refund=${res.refundedPaise}` : ''}`)
}
