'use server'
import { updateTag } from 'next/cache'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { db, doctors, settings } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import type { Json } from '@/lib/db/types'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { locales, type Locale } from '@/i18n/config'
import { baseMessages } from '@/i18n/messages'
import { DOCTOR_TEXT_KEYS } from '@/lib/site-text/catalog'
import { refreshSiteText, saveSiteText, type TextEdit } from '@/lib/site-text/save'
import { failure, str, success, zodFailure, type ActionState } from '@/lib/admin/action-state'

const LANGUAGES = Object.keys(baseMessages.en.pages.shared.languageNames)

const optional = (max: number) => z.string().trim().max(max, `At most ${max} characters.`)

const profileSchema = z.object({
  name_en: z.string().trim().min(3, 'Enter the doctor’s name.').max(120, 'At most 120 characters.'),
  name_hi: optional(120),
  title_en: optional(200),
  title_hi: optional(200),
  bio_en: optional(8000),
  bio_hi: optional(8000),
  qualifications: z.array(z.string().trim().max(80, 'Each degree: at most 80 characters.')).max(12, 'At most 12 degrees.'),
  registration_no: optional(60),
  years_experience: z.union([z.literal(''), z.coerce.number().int('Whole years only.').min(0).max(80, 'Check the number of years.')]),
  languages: z.array(z.enum(LANGUAGES as [string, ...string[]])),
  photo_url: z
    .string()
    .trim()
    .max(500)
    // Only photos stored on this site: uploads, or the images shipped with it.
    .refine((v) => v === '' || /^\/(uploads|images)\/[\w./-]+$/.test(v) && !v.includes('..'), 'Upload the photo again.'),
})

function i18n(en: string, hi: string) {
  return hi ? { en, hi } : { en }
}

/** Saves the doctor's record and the profile text shown on the Doctor page. */
export async function saveDoctorProfile(doctorId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('content')
  const [doctor] = await db.select().from(doctors).where(eq(doctors.id, doctorId))
  if (!doctor) return failure('This doctor profile no longer exists. Reload the page.')

  let qualifications: unknown = []
  let text: unknown = {}
  try {
    qualifications = JSON.parse(str(fd, 'qualifications') || '[]')
    text = JSON.parse(str(fd, 'text') || '{}')
  } catch {
    return failure('The form could not be read. Reload the page and try again.')
  }
  const parsed = profileSchema.safeParse({
    name_en: str(fd, 'name_en'),
    name_hi: str(fd, 'name_hi'),
    title_en: str(fd, 'title_en'),
    title_hi: str(fd, 'title_hi'),
    bio_en: str(fd, 'bio_en'),
    bio_hi: str(fd, 'bio_hi'),
    qualifications: Array.isArray(qualifications) ? qualifications.filter((q) => typeof q === 'string' && q.trim()) : [],
    registration_no: str(fd, 'registration_no'),
    years_experience: str(fd, 'years_experience'),
    languages: fd.getAll('languages').map(String),
    photo_url: str(fd, 'photo_url'),
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const p = parsed.data

  const edits: TextEdit[] = []
  for (const locale of locales as readonly Locale[]) {
    const values = (text as Record<string, unknown>)?.[locale]
    if (!values || typeof values !== 'object') continue
    for (const key of DOCTOR_TEXT_KEYS) if (key in values) edits.push({ locale, key, value: (values as Record<string, unknown>)[key] })
  }
  // The record is already valid; the text is checked in full before any of it is written.
  const textResult = await saveSiteText(edits, user.id)
  if (!textResult.ok) return failure('Some text needs correcting. See the highlighted fields.', textResult.errors)

  const after = {
    name: i18n(p.name_en, p.name_hi),
    title: p.title_en ? i18n(p.title_en, p.title_hi) : null,
    bio: p.bio_en ? i18n(p.bio_en.replace(/\r\n/g, '\n'), p.bio_hi.replace(/\r\n/g, '\n')) : null,
    qualifications: p.qualifications,
    registration_no: p.registration_no || null,
    years_experience: p.years_experience === '' ? null : p.years_experience,
    languages: p.languages,
    photo_url: p.photo_url || null,
  }
  await db.update(doctors).set({ ...after, updated_at: iso() }).where(eq(doctors.id, doctor.id))

  // The clinic's doctor name (used where no doctor record is loaded, e.g. the patient app) follows.
  // The clinic settings row is locked so a settings save running at the same time is not overwritten.
  const clinicChanged = await withTx(db, async (tx) => {
    const [clinic] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, 'clinic')).for('update')
    const clinicValue = (clinic?.value ?? null) as { doctorName?: unknown } | null
    if (!clinicValue || JSON.stringify(clinicValue.doctorName) === JSON.stringify(after.name)) return false
    await tx
      .update(settings)
      .set({ value: { ...clinicValue, doctorName: after.name } as Json, updated_by: user.id, updated_at: iso() })
      .where(eq(settings.key, 'clinic'))
    return true
  })
  if (clinicChanged) updateTag(TAGS.settings)

  const before = {
    name: doctor.name,
    title: doctor.title,
    bio: doctor.bio,
    qualifications: doctor.qualifications,
    registration_no: doctor.registration_no,
    years_experience: doctor.years_experience,
    languages: doctor.languages,
    photo_url: doctor.photo_url,
  }
  await audit(user, 'doctor.update', 'doctors', doctor.id, {
    before: { ...before, text: Object.fromEntries(textResult.changes.map((c) => [`${c.locale}:${c.key}`, c.before])) },
    after: { ...after, text: Object.fromEntries(textResult.changes.map((c) => [`${c.locale}:${c.key}`, c.after])) },
  })
  updateTag(TAGS.doctors)
  refreshSiteText()
  return success('Doctor profile saved. The website updates immediately.')
}
