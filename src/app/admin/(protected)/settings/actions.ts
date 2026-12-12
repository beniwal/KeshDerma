'use server'
import { randomUUID } from 'node:crypto'
import { revalidatePath, updateTag } from 'next/cache'
import { z } from 'zod'
import { and, eq, or } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, settings, staff, users } from '@/lib/db'
import { isUniqueViolation } from '@/lib/db/errors'
import { withTx } from '@/lib/db/tx'
import { iso } from '@/lib/db/time'
import type { Json } from '@/lib/db/types'
import { sendPasswordLink } from '@/lib/auth/links'
import { getAppSession, revokeAppSession, revokeStaffAppSessions } from '@/lib/auth/app-sessions'
import { audit } from '@/lib/audit'
import { emailConfigured } from '@/lib/email-settings'
import { TAGS } from '@/lib/cache-tags'
import { normalizePhone } from '@/lib/phone'
import {
  bookingSettingsSchema,
  clinicSettingsSchema,
  siteSettingsSchema,
} from '@/lib/settings-schema'
import { failure, success, str, zodFailure, type ActionState } from '@/lib/admin/action-state'

/** Store a settings group and return its previous value (for the audit log). */
async function saveSetting(key: 'clinic' | 'booking' | 'site', value: unknown, userId: string): Promise<Json | null> {
  return withTx(db, async (tx) => {
    // Locked so two saves at once each record the value they actually replaced.
    const [before] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).for('update')
    const set = { value: value as Json, updated_by: userId, updated_at: iso() }
    await tx
      .insert(settings)
      .values({ key, ...set })
      .onDuplicateKeyUpdate({ set })
    return before?.value ?? null
  })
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

/** The code from a verification meta tag: staff may paste the whole `<meta … content="…">` tag or just the code. */
function verificationCode(input: string): string {
  const m = /content\s*=\s*["']([^"']+)["']/i.exec(input)
  return (m ? m[1] : input).trim()
}

export async function saveSite(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('settings')
  const annEn = str(fd, 'announcement_en')
  const parsed = siteSettingsSchema.safeParse({
    whatsappMessage: { en: str(fd, 'wa_en'), hi: str(fd, 'wa_hi') },
    announcement: annEn ? { en: annEn, hi: str(fd, 'announcement_hi') } : null,
    analytics: { provider: str(fd, 'analytics_provider') || 'none', id: str(fd, 'analytics_id') },
    seo: {
      googleVerification: verificationCode(str(fd, 'seo_google')),
      bingVerification: verificationCode(str(fd, 'seo_bing')),
      keywords: { en: str(fd, 'seo_keywords_en'), hi: str(fd, 'seo_keywords_hi') },
    },
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const before = await saveSetting('site', parsed.data, user.id)
  await audit(user, 'settings.update', 'settings', 'site', { before, after: parsed.data })
  updateTag(TAGS.settings)
  return success('Website settings saved.')
}

// ----------------------------------------------------------------------------- staff

const roleSchema = z.enum(['owner', 'doctor', 'reception', 'editor'])

/** An invitation result also carries the sign-in link, so the owner can copy it and share it another way. */
export type InviteState = ActionState & { link?: string }

async function linkSent(email: string, link: string): Promise<InviteState> {
  const message = (await emailConfigured())
    ? `Invitation sent to ${email}. You can also share this link (valid 72 hours): ${link}`
    : `Email is not set up, so share this link with ${email} yourself (valid 72 hours): ${link}`
  return { ...success(message), link }
}

export async function inviteStaff(_prev: InviteState, fd: FormData): Promise<InviteState> {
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

  const { email } = parsed.data
  const taken = failure('A user with this email address has already been registered.', { email: 'Already registered.' })
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
  if (existing) return taken
  const row = {
    full_name: parsed.data.full_name,
    email,
    role: parsed.data.role,
    doctor_id: parsed.data.role === 'doctor' ? parsed.data.doctor_id : null,
    active: true,
  }
  const userId = randomUUID()
  try {
    // No password yet: the invited person chooses one from the emailed link. The unique email key
    // catches an invitation for the same address made between the check above and this insert.
    await withTx(db, async (tx) => {
      await tx.insert(users).values({ id: userId, email, password_hash: null })
      await tx.insert(staff).values({ user_id: userId, ...row })
    })
  } catch (e) {
    if (isUniqueViolation(e)) return taken
    throw e
  }
  await audit(user, 'staff.invite', 'staff', userId, { after: { user_id: userId, ...row } })
  const link = await sendPasswordLink(userId, email, 'invite', user.fullName)
  revalidatePath('/admin/settings/staff')
  return await linkSent(email, link)
}

/** A new invitation link for someone who has not chosen a password yet (the earlier link stops working). */
export async function resendInvite(_prev: InviteState, fd: FormData): Promise<InviteState> {
  const user = await requireRole('settings')
  const parsed = z.uuid().safeParse(str(fd, 'user_id'))
  if (!parsed.success) return failure('Staff member not found.')
  const [member] = await db
    .select({ id: users.id, email: users.email, password_hash: users.password_hash, active: staff.active })
    .from(staff)
    .innerJoin(users, eq(users.id, staff.user_id))
    .where(eq(staff.user_id, parsed.data))
  if (!member) return failure('Staff member not found.')
  if (member.password_hash) return failure('They have already chosen a password. If they forgot it, they can reset it from the sign-in page.')
  if (!member.active) return failure('Reactivate this login before sending a new invitation.')
  const link = await sendPasswordLink(member.id, member.email, 'invite', user.fullName)
  await audit(user, 'staff.invite_resend', 'staff', member.id)
  revalidatePath('/admin/settings/staff')
  return await linkSent(member.email, link)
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
  const after = { role, doctor_id: role === 'doctor' ? doctor_id : null, active }
  const result = await withTx(db, async (tx): Promise<{ refused: ActionState } | { before: typeof staff.$inferSelect }> => {
    // Lock this member and every active owner in one statement (primary-key order), so two owners
    // demoting or deactivating each other at once queue here and the second sees the first's
    // change: there is always at least one active owner left.
    const rows = await tx
      .select()
      .from(staff)
      .where(or(eq(staff.user_id, user_id), and(eq(staff.role, 'owner'), eq(staff.active, true))))
      .orderBy(staff.user_id)
      .for('update')
    const before = rows.find((r) => r.user_id === user_id)
    if (!before) return { refused: failure('Staff member not found.') }
    if (user_id === user.id && (!active || role !== 'owner')) return { refused: failure('You cannot remove your own owner access.') }
    const activeOwners = rows.filter((r) => r.role === 'owner' && r.active).length
    if (before.role === 'owner' && before.active && (role !== 'owner' || !active) && activeOwners <= 1) {
      return { refused: failure('There must always be at least one active owner.') }
    }
    if (role === 'doctor' && !doctor_id) return { refused: failure('Choose which doctor profile this login belongs to.') }
    // staff.active is the only switch: an inactive login is refused on its very next request.
    await tx.update(staff).set(after).where(eq(staff.user_id, user_id))
    // The admin app would refuse them too; ending the sessions also clears their phones from the list.
    if (!active && before.active) await revokeStaffAppSessions(user_id, 'deactivated', tx)
    return { before }
  })
  if ('refused' in result) return result.refused
  const { before } = result
  await audit(user, active === before.active ? 'staff.update' : active ? 'staff.reactivate' : 'staff.deactivate', 'staff', user_id, {
    before: { role: before.role, doctor_id: before.doctor_id, active: before.active },
    after,
  })
  revalidatePath('/admin/settings/staff')
  return success('Saved.')
}

/** Remove a staff member's two-factor setup (e.g. lost phone). They will enrol again at next sign-in. */
export async function resetStaffMfa(fd: FormData): Promise<void> {
  const user = await requireRole('settings')
  const userId = z.uuid().parse(str(fd, 'user_id'))
  await db
    .update(users)
    .set({ totp_secret: null, totp_pending_secret: null, totp_confirmed_at: null, totp_last_step: null })
    .where(eq(users.id, userId))
  await audit(user, 'staff.mfa_reset', 'staff', userId)
  revalidatePath('/admin/settings/staff')
}

/** Sign out one phone from the admin app (e.g. lost or replaced). */
export async function revokeStaffDevice(fd: FormData): Promise<void> {
  const user = await requireRole('settings')
  const sessionId = z.uuid().parse(str(fd, 'session_id'))
  const session = await getAppSession(sessionId)
  if (session?.subject_type === 'staff' && (await revokeAppSession(sessionId, 'revoked_by_owner'))) {
    await audit(user, 'staff.app_session_revoke', 'staff', session.user_id, { after: { session_id: sessionId } })
  }
  revalidatePath('/admin/settings/staff')
}
