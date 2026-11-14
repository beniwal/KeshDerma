'use server'
import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { env } from '@/lib/env'
import { TAGS } from '@/lib/cache-tags'
import { normalizePhone } from '@/lib/phone'
import {
  bookingSettingsSchema,
  clinicSettingsSchema,
  siteSettingsSchema,
} from '@/lib/settings-schema'
import { failure, success, str, zodFailure, type ActionState } from '@/lib/admin/action-state'
import type { Json } from '@/lib/supabase/database.types'

async function saveSetting(key: 'clinic' | 'booking' | 'site', value: unknown, userId: string) {
  const db = serviceDb()
  const { data: before } = await db.from('settings').select('value').eq('key', key).maybeSingle()
  const { error } = await db.from('settings').upsert({ key, value: value as { [k: string]: Json | undefined }, updated_by: userId })
  if (error) throw new Error(error.message)
  return before?.value ?? null
}

function num(fd: FormData, name: string): number {
  const v = Number(str(fd, name))
  return Number.isFinite(v) ? v : NaN
}

function phoneOrRaw(v: string): string {
  return normalizePhone(v) ?? v
}

export async function saveClinic(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  let hours: unknown = []
  try {
    hours = JSON.parse(str(fd, 'hours') || '[]')
  } catch {
    return failure('Clinic hours could not be read. Reload the page and try again.')
  }
  const candidate = {
    name: str(fd, 'name'),
    legalName: str(fd, 'legalName'),
    tagline: { en: str(fd, 'tagline_en'), hi: str(fd, 'tagline_hi') },
    doctorName: { en: str(fd, 'doctorName_en'), hi: str(fd, 'doctorName_hi') },
    phone: phoneOrRaw(str(fd, 'phone')),
    whatsapp: phoneOrRaw(str(fd, 'whatsapp')),
    email: str(fd, 'email'),
    address: {
      line1: str(fd, 'line1'),
      line2: str(fd, 'line2'),
      city: str(fd, 'city'),
      state: str(fd, 'state'),
      stateCode: str(fd, 'stateCode'),
      pincode: str(fd, 'pincode'),
      country: 'IN',
    },
    geo: { lat: num(fd, 'lat'), lng: num(fd, 'lng') },
    mapUrl: str(fd, 'mapUrl'),
    googlePlaceId: str(fd, 'googlePlaceId'),
    googleReviewUrl: str(fd, 'googleReviewUrl'),
    gstin: str(fd, 'gstin').toUpperCase(),
    hours,
    social: { instagram: str(fd, 'instagram'), facebook: str(fd, 'facebook'), youtube: str(fd, 'youtube') },
    stats: { years: num(fd, 'years'), patients: num(fd, 'patients'), treatments: num(fd, 'treatments') },
  }
  const parsed = clinicSettingsSchema.safeParse(candidate)
  if (!parsed.success) return zodFailure(parsed.error)
  const before = await saveSetting('clinic', parsed.data, user.id)
  await audit(user, 'settings.update', 'settings', 'clinic', { before, after: parsed.data })
  updateTag(TAGS.settings)
  return success('Clinic details saved. The website updates immediately.')
}

export async function saveBooking(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const reminders = str(fd, 'reminderHoursBefore')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
  const parsed = bookingSettingsSchema.safeParse({
    holdMinutes: num(fd, 'holdMinutes'),
    cancelCutoffHours: num(fd, 'cancelCutoffHours'),
    rescheduleCutoffHours: num(fd, 'rescheduleCutoffHours'),
    fullRefundBeforeHours: num(fd, 'fullRefundBeforeHours'),
    lateCancelRefundPercent: num(fd, 'lateCancelRefundPercent'),
    reminderHoursBefore: reminders,
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const before = await saveSetting('booking', parsed.data, user.id)
  await audit(user, 'settings.update', 'settings', 'booking', { before, after: parsed.data })
  updateTag(TAGS.settings)
  return success('Booking policy saved.')
}

export async function saveSite(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const annEn = str(fd, 'announcement_en')
  const parsed = siteSettingsSchema.safeParse({
    whatsappMessage: { en: str(fd, 'wa_en'), hi: str(fd, 'wa_hi') },
    announcement: annEn ? { en: annEn, hi: str(fd, 'announcement_hi') } : null,
    analytics: { provider: str(fd, 'analytics_provider') || 'none', id: str(fd, 'analytics_id') },
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const before = await saveSetting('site', parsed.data, user.id)
  await audit(user, 'settings.update', 'settings', 'site', { before, after: parsed.data })
  updateTag(TAGS.settings)
  return success('Website settings saved.')
}

// ----------------------------------------------------------------------------- staff

const roleSchema = z.enum(['owner', 'doctor', 'reception', 'editor'])

async function activeOwnerCount(): Promise<number> {
  const { count } = await serviceDb().from('staff').select('user_id', { count: 'exact', head: true }).eq('role', 'owner').eq('active', true)
  return count ?? 0
}

export async function inviteStaff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const parsed = z
    .object({
      email: z.email('Enter a valid email.'),
      full_name: z.string().min(2, 'Enter the full name.').max(120),
      role: roleSchema,
      doctor_id: z.union([z.uuid(), z.literal('')]),
    })
    .safeParse({ email: str(fd, 'email').toLowerCase(), full_name: str(fd, 'full_name'), role: str(fd, 'role'), doctor_id: str(fd, 'doctor_id') })
  if (!parsed.success) return zodFailure(parsed.error)
  if (parsed.data.role === 'doctor' && !parsed.data.doctor_id) return failure('Choose which doctor profile this login belongs to.', { doctor_id: 'Required for doctors.' })

  const db = serviceDb()
  const { data: invited, error } = await db.auth.admin.inviteUserByEmail(parsed.data.email, {
    redirectTo: `${env.siteUrl}/admin/auth/callback?next=/admin/set-password`,
    data: { full_name: parsed.data.full_name },
  })
  if (error || !invited.user) return failure(error?.message ?? 'Could not send the invitation.')
  const row = {
    user_id: invited.user.id,
    full_name: parsed.data.full_name,
    email: parsed.data.email,
    role: parsed.data.role,
    doctor_id: parsed.data.role === 'doctor' ? parsed.data.doctor_id : null,
    active: true,
  }
  const { error: insErr } = await db.from('staff').upsert(row)
  if (insErr) return failure(insErr.message)
  await audit(user, 'staff.invite', 'staff', invited.user.id, { after: row })
  revalidatePath('/admin/settings/staff')
  return success(`Invitation sent to ${parsed.data.email}.`)
}

export async function updateStaff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const parsed = z
    .object({ user_id: z.uuid(), role: roleSchema, doctor_id: z.union([z.uuid(), z.literal('')]), active: z.enum(['true', 'false']) })
    .safeParse({
      user_id: str(fd, 'user_id'),
      role: str(fd, 'role'),
      doctor_id: str(fd, 'doctor_id'),
      // The hidden field carries the current value; a Deactivate/Reactivate button appends the new one.
      active: String(fd.getAll('active').at(-1) ?? 'true'),
    })
  if (!parsed.success) return failure('Check the form and try again.')
  const { user_id, role, doctor_id } = parsed.data
  const active = parsed.data.active === 'true'
  const db = serviceDb()
  const { data: before } = await db.from('staff').select('*').eq('user_id', user_id).single()
  if (!before) return failure('Staff member not found.')
  if (user_id === user.id && (!active || role !== 'owner')) return failure('You cannot remove your own owner access.')
  if (before.role === 'owner' && before.active && (role !== 'owner' || !active) && (await activeOwnerCount()) <= 1) {
    return failure('There must always be at least one active owner.')
  }
  if (role === 'doctor' && !doctor_id) return failure('Choose which doctor profile this login belongs to.')
  const after = { role, doctor_id: role === 'doctor' ? doctor_id : null, active }
  const { error } = await db.from('staff').update(after).eq('user_id', user_id)
  if (error) return failure(error.message)
  // Block or unblock sign-in at the auth level too.
  await db.auth.admin.updateUserById(user_id, { ban_duration: active ? 'none' : '876000h' })
  await audit(user, active === before.active ? 'staff.update' : active ? 'staff.reactivate' : 'staff.deactivate', 'staff', user_id, {
    before: { role: before.role, doctor_id: before.doctor_id, active: before.active },
    after,
  })
  revalidatePath('/admin/settings/staff')
  return success('Saved.')
}

/** Remove a staff member's two-factor factors (e.g. lost phone). They will enrol again at next sign-in. */
export async function resetStaffMfa(fd: FormData): Promise<void> {
  const user = await requireRole('settings')
  const userId = z.uuid().parse(str(fd, 'user_id'))
  const db = serviceDb()
  const { data } = await db.auth.admin.mfa.listFactors({ userId })
  for (const f of data?.factors ?? []) await db.auth.admin.mfa.deleteFactor({ userId, id: f.id })
  await audit(user, 'staff.mfa_reset', 'staff', userId)
  revalidatePath('/admin/settings/staff')
}
