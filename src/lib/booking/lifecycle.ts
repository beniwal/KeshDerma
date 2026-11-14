import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import { getBookingSettingsFresh } from '@/lib/settings'
import { audit } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { refundForCancellation } from '@/lib/payments'
import { deleteEvent } from '@/lib/calendar/google'
import { staffText } from '@/lib/notify/templates/booking'
import { utcToIstParts } from '@/lib/time'
import { findSlot } from './slots'
import { loadAvailability, type AppointmentRow } from './data'
import { isHoldExpired, isLive, refundPercentFor } from './policy'
import {
  bookedNoticeKind,
  loadAppointment,
  paidPaiseFor,
  runAfter,
  sendPatientNotice,
  sendStaffAlert,
  syncCalendar,
  type AppointmentContext,
} from './notices'

export type Actor = { id: string; email: string } | null | undefined

function alertInput(ctx: AppointmentContext) {
  return {
    ref: ctx.appt.ref,
    patientName: ctx.patient.name,
    patientPhone: ctx.patient.phone,
    serviceName: tx(ctx.service.name, 'en'),
    startAt: ctx.appt.start_at,
    source: ctx.appt.source,
    paymentMode: ctx.appt.payment_mode,
    feePaise: ctx.appt.fee_paise,
  }
}

const snapshot = (a: Pick<AppointmentRow, 'status' | 'start_at' | 'ref' | 'payment_mode'>) => ({
  status: a.status,
  start_at: a.start_at,
  ref: a.ref,
  payment_mode: a.payment_mode,
})

// ----------------------------------------------------------------------------- payment confirmation

/**
 * Called by the payments code when Razorpay reports a captured payment for an appointment.
 * Moves a held (or just-expired) appointment to confirmed, syncs the calendar and sends
 * the confirmation WhatsApp + email. Idempotent.
 * Returns 'conflict' when the slot was taken after the hold expired (payments then refunds).
 */
export async function confirmAppointmentAfterPayment(appointmentId: string): Promise<'confirmed' | 'already' | 'conflict' | 'not_found'> {
  const db = serviceDb()
  const { data: row, error: readError } = await db.from('appointments').select('id, status, ref').eq('id', appointmentId).maybeSingle()
  if (readError) throw new Error(`confirm: ${readError.message}`)
  if (!row) return 'not_found'
  if (row.status === 'confirmed' || row.status === 'completed' || row.status === 'no_show') return 'already'
  if (row.status === 'cancelled') return 'conflict'

  // held or expired → confirmed. If the hold expired and someone else took the time,
  // the exclusion constraint rejects the update with 23P01.
  const { data: updated, error } = await db
    .from('appointments')
    .update({ status: 'confirmed', hold_expires_at: null })
    .eq('id', appointmentId)
    .in('status', ['held', 'expired'])
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23P01' || error.code === '40P01') {
      await audit(null, 'appointment.payment_conflict', 'appointment', appointmentId, { before: { status: row.status } })
      runAfter('payment-conflict-alert', async () => {
        const ctx = await loadAppointment(appointmentId)
        if (ctx) await sendStaffAlert(staffText.conflict(alertInput(ctx)), appointmentId)
      })
      return 'conflict'
    }
    throw new Error(`confirm: ${error.message}`)
  }
  if (!updated) {
    // Lost a race with another confirmation (webhook + checkout verification arriving together).
    const { data: again } = await db.from('appointments').select('status').eq('id', appointmentId).maybeSingle()
    if (!again) return 'not_found'
    return again.status === 'confirmed' || again.status === 'completed' ? 'already' : 'conflict'
  }

  await audit(null, 'appointment.confirm_payment', 'appointment', appointmentId, { before: { status: row.status }, after: { status: 'confirmed' } })
  runAfter('payment-confirmed', async () => {
    const ctx = await loadAppointment(appointmentId)
    if (!ctx) return
    await syncCalendar(ctx)
    await sendPatientNotice('confirmed', ctx)
    await sendStaffAlert(staffText.newBooking({ ...alertInput(ctx), paid: true }), appointmentId)
  })
  return 'confirmed'
}

/** Build the patient's manage link (reschedule / cancel / receipts) from a raw token. */
export function manageUrl(locale: 'en' | 'hi', rawToken: string): string {
  return `/${locale}/appointment/${rawToken}`
}

// ----------------------------------------------------------------------------- cancel

export type CancelResult =
  | { ok: true; refundedPaise: number; percent: number; paidPaise: number; refundFailed: boolean }
  | { ok: false; error: 'not_found' | 'not_cancellable' }

/**
 * Cancel a live appointment. Refund: an explicit `refundPercent` (owner override, or 100 for
 * clinic-initiated cancellations), otherwise the policy (100% when cancelled at least
 * fullRefundBeforeHours before, else lateCancelRefundPercent). System cancellations refund in full.
 */
export async function cancelAppointment(
  id: string,
  by: 'patient' | 'staff' | 'system',
  reason: string | null,
  actor?: Actor,
  opts: { refundPercent?: number; notify?: boolean } = {},
): Promise<CancelResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'not_found' }
  if (ctx.appt.status !== 'held' && ctx.appt.status !== 'confirmed') return { ok: false, error: 'not_cancellable' }

  const now = new Date()
  const { data: updated, error } = await serviceDb()
    .from('appointments')
    .update({
      status: 'cancelled',
      cancelled_at: now.toISOString(),
      cancelled_by: by,
      cancel_reason: reason?.slice(0, 500) || null,
      hold_expires_at: null,
    })
    .eq('id', id)
    .in('status', ['held', 'confirmed'])
    .select('id')
    .maybeSingle()
  if (error) throw new Error(`cancel: ${error.message}`)
  if (!updated) return { ok: false, error: 'not_cancellable' }

  const { paid } = await paidPaiseFor(id)
  let percent = 0
  let refundedPaise = 0
  let refundFailed = false
  if (paid > 0) {
    const settings = await getBookingSettingsFresh()
    percent =
      opts.refundPercent != null
        ? Math.max(0, Math.min(100, Math.round(opts.refundPercent)))
        : by === 'system'
          ? 100
          : refundPercentFor(ctx.appt.start_at, now, settings)
    if (percent > 0) {
      try {
        refundedPaise = (await refundForCancellation(id, percent, reason || 'Appointment cancelled', actor ?? null)).refundedPaise
      } catch (err) {
        refundFailed = true
        console.error('[booking] refund failed', ctx.appt.ref, err instanceof Error ? err.message : err)
      }
    }
  }

  await audit(actor ?? null, 'appointment.cancel', 'appointment', id, {
    before: snapshot(ctx.appt),
    after: { status: 'cancelled', cancelled_by: by, reason, refund_percent: percent, refunded_paise: refundedPaise, refund_failed: refundFailed },
  })

  runAfter('cancelled', async () => {
    await deleteEvent(ctx.doctor.google_calendar_id, ctx.appt.google_event_id)
    if (ctx.appt.google_event_id) await serviceDb().from('appointments').update({ google_event_id: null }).eq('id', id)
    if (opts.notify !== false) {
      await sendPatientNotice('cancelled', ctx, { refund: { paidPaise: paid, refundedPaise, refundFailed } })
    }
    if (by === 'patient' || refundFailed) {
      await sendStaffAlert(staffText.cancelled({ ...alertInput(ctx), by }) + (refundFailed ? ' · refund could not be started automatically' : ''), id)
    }
  })
  return { ok: true, refundedPaise, percent, paidPaise: paid, refundFailed }
}

// ----------------------------------------------------------------------------- reschedule

export type RescheduleResult =
  | { ok: true; appointment: AppointmentRow }
  | { ok: false; error: 'not_found' | 'not_reschedulable' | 'slot_taken' | 'hold_expired' }

/**
 * Move a live appointment to a new start. Atomic in the database (reschedule_appointment):
 * the old row is cancelled with reason "rescheduled", the new row keeps the token hash, fee,
 * payment mode and confirmed status, and payments/invoices move with it.
 */
export async function rescheduleAppointment(id: string, newStartISO: string, actor?: Actor, opts: { notify?: boolean } = {}): Promise<RescheduleResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'not_found' }
  const now = new Date()
  if (isHoldExpired(ctx.appt, now)) return { ok: false, error: 'hold_expired' }
  if (!isLive(ctx.appt, now)) return { ok: false, error: 'not_reschedulable' }

  const staff = Boolean(actor)
  const date = utcToIstParts(new Date(newStartISO)).date
  const days = await loadAvailability(ctx.doctor, ctx.service, date, 1, { staff, excludeAppointmentId: id, now })
  const slot = findSlot(days, newStartISO)
  if (!slot || !slot.available) return { ok: false, error: 'slot_taken' }

  const settings = await getBookingSettingsFresh()
  const { data, error } = await serviceDb().rpc('reschedule_appointment', {
    p_appointment_id: id,
    p_new_start: slot.start,
    p_hold_minutes: settings.holdMinutes,
    p_cancelled_by: staff ? 'staff' : 'patient',
    ...(actor ? { p_actor: actor.id } : {}),
  })
  if (error) {
    // 40P01: a concurrent booking for the same time won the exclusion-constraint race.
    if (error.code === '23P01' || error.code === '40P01') return { ok: false, error: 'slot_taken' }
    if (error.message.includes('hold_expired')) return { ok: false, error: 'hold_expired' }
    if (error.code === '22023' || error.code === 'P0002') return { ok: false, error: 'not_reschedulable' }
    throw new Error(`reschedule: ${error.message}`)
  }
  const fresh = data as AppointmentRow

  await audit(actor ?? null, 'appointment.reschedule', 'appointment', fresh.id, {
    before: { id, ...snapshot(ctx.appt) },
    after: { id: fresh.id, ...snapshot(fresh), rescheduled_from: id },
  })

  runAfter('rescheduled', async () => {
    await deleteEvent(ctx.doctor.google_calendar_id, ctx.appt.google_event_id)
    const next = await loadAppointment(fresh.id)
    if (!next) return
    await syncCalendar(next)
    if (opts.notify !== false) await sendPatientNotice('rescheduled', next)
    if (!staff) {
      await sendStaffAlert(staffText.rescheduled({ ...alertInput(next), oldRef: ctx.appt.ref, oldStartAt: ctx.appt.start_at }), fresh.id)
    }
  })
  return { ok: true, appointment: fresh }
}

// ----------------------------------------------------------------------------- front desk

type SimpleResult = { ok: true } | { ok: false; error: string }

/** Staff confirmation of a held/expired booking (e.g. patient will pay at the clinic). */
export async function confirmByStaff(id: string, actor: Actor): Promise<SimpleResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'Appointment not found.' }
  if (ctx.appt.status === 'confirmed') return { ok: true }
  if (ctx.appt.status !== 'held' && ctx.appt.status !== 'expired') return { ok: false, error: `A ${ctx.appt.status} appointment cannot be confirmed.` }
  const { paid } = await paidPaiseFor(id)
  const { data, error } = await serviceDb()
    .from('appointments')
    .update({ status: 'confirmed', hold_expires_at: null, ...(paid > 0 ? {} : { payment_mode: 'at_clinic' as const }) })
    .eq('id', id)
    .in('status', ['held', 'expired'])
    .select('id')
    .maybeSingle()
  if (error) {
    if (error.code === '23P01' || error.code === '40P01') return { ok: false, error: 'That time has been taken by another booking. Reschedule instead.' }
    throw new Error(error.message)
  }
  if (!data) return { ok: false, error: 'The appointment changed meanwhile. Reload and try again.' }
  await audit(actor ?? null, 'appointment.confirm_staff', 'appointment', id, {
    before: snapshot(ctx.appt),
    after: { status: 'confirmed', payment_mode: paid > 0 ? ctx.appt.payment_mode : 'at_clinic' },
  })
  runAfter('staff-confirmed', async () => {
    const next = await loadAppointment(id)
    if (!next) return
    await syncCalendar(next)
    await sendPatientNotice(bookedNoticeKind(next, paid), next)
  })
  return { ok: true }
}

export async function markArrived(id: string, actor: Actor): Promise<SimpleResult> {
  const { data: before } = await serviceDb().from('appointments').select('status, arrived_at').eq('id', id).maybeSingle()
  if (!before) return { ok: false, error: 'Appointment not found.' }
  if (before.status !== 'confirmed') return { ok: false, error: 'Only confirmed appointments can be marked arrived.' }
  if (before.arrived_at) return { ok: true }
  const at = new Date().toISOString()
  const { error } = await serviceDb().from('appointments').update({ arrived_at: at }).eq('id', id).eq('status', 'confirmed')
  if (error) throw new Error(error.message)
  await audit(actor ?? null, 'appointment.arrived', 'appointment', id, { before: { arrived_at: null }, after: { arrived_at: at } })
  return { ok: true }
}

/** Mark completed and ask for feedback once (link /{locale}/feedback?a=<ref>). */
export async function markCompleted(id: string, actor: Actor, opts: { requestFeedback?: boolean } = {}): Promise<SimpleResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'Appointment not found.' }
  if (ctx.appt.status === 'completed') return { ok: true }
  if (ctx.appt.status !== 'confirmed') return { ok: false, error: 'Only confirmed appointments can be completed.' }
  const at = new Date().toISOString()
  const askFeedback = opts.requestFeedback !== false && !ctx.appt.feedback_requested_at
  const { data, error } = await serviceDb()
    .from('appointments')
    .update({
      status: 'completed',
      completed_at: at,
      arrived_at: ctx.appt.arrived_at ?? at,
      ...(askFeedback ? { feedback_requested_at: at } : {}),
    })
    .eq('id', id)
    .eq('status', 'confirmed')
    .select('id')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return { ok: false, error: 'The appointment changed meanwhile. Reload and try again.' }
  await audit(actor ?? null, 'appointment.complete', 'appointment', id, { before: snapshot(ctx.appt), after: { status: 'completed', feedback_requested: askFeedback } })
  if (askFeedback) runAfter('feedback-request', () => sendPatientNotice('feedback', ctx))
  return { ok: true }
}

export async function markNoShow(id: string, actor: Actor): Promise<SimpleResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'Appointment not found.' }
  if (ctx.appt.status !== 'confirmed') return { ok: false, error: 'Only confirmed appointments can be marked as no-show.' }
  const { data, error } = await serviceDb()
    .from('appointments')
    .update({ status: 'no_show' })
    .eq('id', id)
    .eq('status', 'confirmed')
    .select('id')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return { ok: false, error: 'The appointment changed meanwhile. Reload and try again.' }
  await audit(actor ?? null, 'appointment.no_show', 'appointment', id, { before: snapshot(ctx.appt), after: { status: 'no_show' } })
  return { ok: true }
}

/** Re-send the booking confirmation (WhatsApp + email) with a fresh signed manage link. */
export async function resendConfirmation(id: string, actor: Actor): Promise<SimpleResult> {
  const ctx = await loadAppointment(id)
  if (!ctx) return { ok: false, error: 'Appointment not found.' }
  if (ctx.appt.status !== 'confirmed') return { ok: false, error: 'Only confirmed appointments have a confirmation to resend.' }
  const { paid } = await paidPaiseFor(id)
  await sendPatientNotice(bookedNoticeKind(ctx, paid), ctx)
  await audit(actor ?? null, 'appointment.resend_confirmation', 'appointment', id, {})
  return { ok: true }
}
