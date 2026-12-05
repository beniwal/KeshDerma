/**
 * Content releases: one-off content changes for databases that already exist. The starter content
 * is loaded only into an empty database, so a change the live site needs (new condition pages, the
 * doctor's real details) ships as a release in releases/, applied once by scripts/db-setup.ts on
 * the next deploy. The ids already applied are kept in the `content_releases` setting.
 *
 * A release never overwrites what staff have edited in the admin panel: it inserts pages that are
 * missing, updates the doctor only while the starter's placeholder name is still there, and adds a
 * paragraph to a page only if the paragraph is not already present. The clinic's phone and WhatsApp
 * change only while they are still the starter's placeholder number.
 */
import { and, eq } from 'drizzle-orm'
import type { DB } from '../connection'
import * as s from '../schema'
import onlinePractice from './releases/2026-12-online-practice.json'
import onlineOnlyWording from './releases/2026-12-online-only-wording.json'

type I18n = { en: string; hi?: string }
type PageCopy = {
  title: string
  headline: string
  summary: string
  seo_title: string
  seo_description: string
  body: { [key: string]: s.Json }
}
type NewPage = {
  slug: string
  brand: (typeof s.BRAND_LINES)[number]
  icon: string
  sort: number
  related_slugs: string[]
  translation_group: string
  en: PageCopy
  hi: PageCopy
}
type ServicePatch = Partial<{
  modes: (typeof s.CONSULT_MODES)[number][]
  payment_options: 'online' | 'at_clinic' | 'both'
  name: I18n
  description: I18n
  show_online: boolean
}>
export type ContentRelease = {
  id: string
  description: string
  doctor?: {
    name: I18n
    title: I18n
    bio: I18n
    qualifications: string[]
    photo_url: string
    years_experience: number
  }
  services?: Record<string, ServicePatch>
  newPages?: NewPage[]
  pagePatches?: Record<string, { add_related: string[]; en: string; hi: string }>
  /** Clinic phone and WhatsApp, each set only while the starter's placeholder number is still there. */
  clinicContact?: { phone: string; whatsapp: string }
  /**
   * Exact sentence replacements in condition/treatment pages and blog posts (every text field,
   * including the editor JSON, HTML, FAQs and table of contents). A sentence staff have rewritten
   * no longer matches, so their edits stay.
   */
  textFixes?: { from: string; to: string }[]
}

export const RELEASES: ContentRelease[] = [
  onlinePractice as ContentRelease,
  {
    id: '2026-12-clinic-contact',
    description: "The practice's phone and WhatsApp number.",
    clinicContact: { phone: '+919667112306', whatsapp: '+919667112306' },
  },
  onlineOnlyWording as ContentRelease,
]

type Fix = { from: string; to: string }

function fixString(value: string, fixes: Fix[]): string {
  let out = value
  for (const f of fixes) if (out.includes(f.from)) out = out.split(f.from).join(f.to)
  return out
}

/** The same value with every string inside it fixed (objects and arrays are walked). */
function fixDeep<T>(value: T, fixes: Fix[]): T {
  if (typeof value === 'string') return fixString(value, fixes) as T
  if (Array.isArray(value)) return value.map((v) => fixDeep(v, fixes)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fixDeep(v, fixes)])) as T
  return value
}

/** Only the columns whose value the fixes changed. */
function changedColumns<R extends Record<string, unknown>>(row: R, columns: (keyof R)[], fixes: Fix[]): Partial<R> {
  const patch: Partial<R> = {}
  for (const col of columns) {
    const before = row[col]
    if (before == null) continue
    const after = fixDeep(before, fixes)
    if (JSON.stringify(after) !== JSON.stringify(before)) patch[col] = after
  }
  return patch
}

/** The starter's placeholder phone and WhatsApp number. */
export const PLACEHOLDER_PHONE = '+919000000000'

/** The starter's placeholder doctor name; a release only replaces the doctor while it is still there. */
const STARTER_DOCTOR_NAME = 'Dr. Devendra'
const SETTING_KEY = 'content_releases'

function appliedIds(db: DB): string[] {
  const value = db.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, SETTING_KEY)).get()?.value
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function applyRelease(tx: Parameters<Parameters<DB['transaction']>[0]>[0], r: ContentRelease) {
  const now = new Date().toISOString()

  // The doctor, while the starter's placeholder is still in place.
  const doctor = r.doctor ? tx.select().from(s.doctors).orderBy(s.doctors.sort).limit(1).get() : undefined
  if (r.doctor && doctor && doctor.name.en === STARTER_DOCTOR_NAME) {
    tx.update(s.doctors)
      .set({ ...r.doctor, updated_at: now })
      .where(eq(s.doctors.id, doctor.id))
      .run()
  }
  const clinic = tx.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, 'clinic')).get()?.value as
    | { doctorName?: I18n; phone?: string; whatsapp?: string }
    | undefined
  if (clinic) {
    const next = { ...clinic }
    if (r.doctor && clinic.doctorName?.en === STARTER_DOCTOR_NAME) next.doctorName = r.doctor.name
    if (r.clinicContact && clinic.phone === PLACEHOLDER_PHONE) next.phone = r.clinicContact.phone
    if (r.clinicContact && clinic.whatsapp === PLACEHOLDER_PHONE) next.whatsapp = r.clinicContact.whatsapp
    if (next.doctorName !== clinic.doctorName || next.phone !== clinic.phone || next.whatsapp !== clinic.whatsapp) {
      tx.update(s.settings).set({ value: next, updated_at: now }).where(eq(s.settings.key, 'clinic')).run()
    }
  }

  for (const [slug, patch] of Object.entries(r.services ?? {})) {
    tx.update(s.services)
      .set({ ...patch, updated_at: now })
      .where(eq(s.services.slug, slug))
      .run()
  }

  for (const p of r.newPages ?? []) {
    for (const locale of ['en', 'hi'] as const) {
      const exists = tx
        .select({ id: s.content_pages.id })
        .from(s.content_pages)
        .where(and(eq(s.content_pages.type, 'condition'), eq(s.content_pages.slug, p.slug), eq(s.content_pages.locale, locale)))
        .get()
      if (exists) continue
      const copy = p[locale]
      tx.insert(s.content_pages)
        .values({
          type: 'condition',
          slug: p.slug,
          locale,
          translation_group: p.translation_group,
          brand: p.brand,
          title: copy.title,
          headline: copy.headline,
          summary: copy.summary,
          body: copy.body,
          icon: p.icon,
          related_slugs: p.related_slugs,
          seo_title: copy.seo_title,
          seo_description: copy.seo_description,
          status: 'published',
          needs_review: true,
          sort: p.sort,
        })
        .run()
    }
  }

  if (r.textFixes?.length) {
    for (const row of tx.select().from(s.content_pages).all()) {
      const patch = changedColumns(row, ['title', 'headline', 'summary', 'body', 'seo_title', 'seo_description'], r.textFixes)
      if (Object.keys(patch).length) tx.update(s.content_pages).set({ ...patch, updated_at: now }).where(eq(s.content_pages.id, row.id)).run()
    }
    for (const row of tx.select().from(s.blog_posts).all()) {
      const patch = changedColumns(
        row,
        ['title', 'excerpt', 'content', 'content_html', 'content_text', 'toc', 'faqs', 'seo_title', 'seo_description'],
        r.textFixes,
      )
      if (Object.keys(patch).length) tx.update(s.blog_posts).set({ ...patch, updated_at: now }).where(eq(s.blog_posts.id, row.id)).run()
    }
  }

  for (const [slug, patch] of Object.entries(r.pagePatches ?? {})) {
    const rows = tx
      .select()
      .from(s.content_pages)
      .where(and(eq(s.content_pages.type, 'condition'), eq(s.content_pages.slug, slug)))
      .all()
    for (const row of rows) {
      const paragraph = row.locale === 'hi' ? patch.hi : patch.en
      const body = (row.body && typeof row.body === 'object' && !Array.isArray(row.body) ? row.body : {}) as { [key: string]: s.Json }
      const view = Array.isArray(body.ayurvedaView) ? (body.ayurvedaView as string[]) : []
      const related = [...row.related_slugs, ...patch.add_related.filter((x) => !row.related_slugs.includes(x))]
      if (view.includes(paragraph) && related.length === row.related_slugs.length) continue
      tx.update(s.content_pages)
        .set({
          body: view.includes(paragraph) ? body : { ...body, ayurvedaView: [...view, paragraph] },
          related_slugs: related,
          updated_at: now,
        })
        .where(eq(s.content_pages.id, row.id))
        .run()
    }
  }
}

/** Applies every release not yet recorded, each in its own transaction. Returns the ids applied. */
export function applyContentReleases(db: DB, releases: ContentRelease[] = RELEASES): string[] {
  const done = new Set(appliedIds(db))
  const applied: string[] = []
  for (const release of releases) {
    if (done.has(release.id)) continue
    db.transaction((tx) => {
      applyRelease(tx, release)
      const ids = [...done, ...applied, release.id]
      tx.insert(s.settings)
        .values({ key: SETTING_KEY, value: ids })
        .onConflictDoUpdate({ target: s.settings.key, set: { value: ids, updated_at: new Date().toISOString() } })
        .run()
    })
    applied.push(release.id)
  }
  return applied
}
