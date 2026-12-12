/**
 * Content releases: one-off content changes for databases that already exist. The starter content
 * is loaded only into an empty database, so a change the live site needs (new condition pages, the
 * doctor's real details) ships as a release in releases/, applied once by scripts/db-setup.ts on
 * the next deploy. The ids already applied are kept in the `content_releases` setting.
 *
 * A release never overwrites what staff have edited in the admin panel: it inserts pages that are
 * missing, updates the doctor only while the starter's placeholder name is still there, and adds a
 * paragraph to a page only if the paragraph is not already present. The clinic's phone and WhatsApp
 * change only while they are still the starter's placeholder number. SEO fields change only while
 * they still hold the text the release expects (`from`), new FAQs and paragraphs are appended only
 * if missing, and a new blog post is inserted only if its slug and language are free.
 */
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import type { Conn, Tx } from '../connection'
import * as s from '../schema'
import { withTx } from '../tx'
import onlinePractice from './releases/2026-12-online-practice.json'
import onlineOnlyWording from './releases/2026-12-online-only-wording.json'
import seoRelease from './releases/2026-12-seo.json'

type I18n = { en: string; hi?: string }
type PageCopy = {
  title: string
  headline: string
  summary: string
  seo_title: string
  seo_description: string
  seo_keywords?: string
  body: { [key: string]: s.Json }
}

/** Columns a release may rewrite on an existing page or post (only while they still equal `from`). */
const FIELD_UPDATE_COLUMNS = ['title', 'headline', 'summary', 'excerpt', 'seo_title', 'seo_description', 'seo_keywords'] as const
type FieldUpdateColumn = (typeof FIELD_UPDATE_COLUMNS)[number]
export type FieldUpdate = {
  table: 'content_pages' | 'blog_posts'
  /** Content pages only. */
  type?: 'condition' | 'treatment'
  slug: string
  locale: 'en' | 'hi'
  field: FieldUpdateColumn
  /** The value the release replaces; null or "" for an empty field. Anything else (a staff edit) is kept. */
  from: string | null
  to: string
}

/** Paragraphs and FAQs appended to a page's body, skipping any already there (FAQs match on the question). */
export type BodyAddition = {
  type: 'condition' | 'treatment'
  slug: string
  locale: 'en' | 'hi'
  overview?: string[]
  faqs?: { q: string; a: string }[]
}

/** A complete blog post (rendered HTML, text and contents included), inserted if its slug and language are free. */
export type NewPost = {
  slug: string
  locale: 'en' | 'hi'
  translation_group: string
  title: string
  excerpt: string
  cover_image?: string | null
  cover_alt?: string | null
  content: s.Json
  content_html: string
  content_text: string
  toc: s.Json
  faqs: s.Json
  reading_minutes: number
  /** Defaults to when the release is applied (a minute apart per article, in list order), never in the future. */
  published_at?: string
  seo_title: string
  seo_description: string
  seo_keywords?: string
  tags: string[]
  /** Category slugs; categories that do not exist are skipped. */
  categories: string[]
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
  fieldUpdates?: FieldUpdate[]
  bodyAdditions?: BodyAddition[]
  newPosts?: NewPost[]
}

export const RELEASES: ContentRelease[] = [
  onlinePractice as ContentRelease,
  {
    id: '2026-12-clinic-contact',
    description: "The practice's phone and WhatsApp number.",
    clinicContact: { phone: '+919667112306', whatsapp: '+919667112306' },
  },
  onlineOnlyWording as ContentRelease,
  seoRelease as ContentRelease,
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

/** The release ids already applied. `lock` (inside a transaction) holds the row until it commits. */
async function appliedIds(conn: Conn, lock = false): Promise<string[]> {
  const q = conn.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, SETTING_KEY))
  const [row] = lock ? await q.for('update') : await q
  const value = row?.value
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/**
 * Every read below that decides a write locks the rows it read (FOR UPDATE), so an edit saved in
 * the admin panel while the release runs is either seen by it or waits for it, never overwritten.
 */
async function applyRelease(tx: Tx, r: ContentRelease) {
  const now = new Date().toISOString()

  // The doctor, while the starter's placeholder is still in place.
  const [doctor] = r.doctor ? await tx.select().from(s.doctors).orderBy(s.doctors.sort).limit(1).for('update') : []
  if (r.doctor && doctor && doctor.name.en === STARTER_DOCTOR_NAME) {
    await tx
      .update(s.doctors)
      .set({ ...r.doctor, updated_at: now })
      .where(eq(s.doctors.id, doctor.id))
  }
  const [clinicRow] = await tx.select({ value: s.settings.value }).from(s.settings).where(eq(s.settings.key, 'clinic')).for('update')
  const clinic = clinicRow?.value as { doctorName?: I18n; phone?: string; whatsapp?: string } | undefined
  if (clinic) {
    const next = { ...clinic }
    if (r.doctor && clinic.doctorName?.en === STARTER_DOCTOR_NAME) next.doctorName = r.doctor.name
    if (r.clinicContact && clinic.phone === PLACEHOLDER_PHONE) next.phone = r.clinicContact.phone
    if (r.clinicContact && clinic.whatsapp === PLACEHOLDER_PHONE) next.whatsapp = r.clinicContact.whatsapp
    if (next.doctorName !== clinic.doctorName || next.phone !== clinic.phone || next.whatsapp !== clinic.whatsapp) {
      await tx.update(s.settings).set({ value: next, updated_at: now }).where(eq(s.settings.key, 'clinic'))
    }
  }

  for (const [slug, patch] of Object.entries(r.services ?? {})) {
    await tx
      .update(s.services)
      .set({ ...patch, updated_at: now })
      .where(eq(s.services.slug, slug))
  }

  for (const p of r.newPages ?? []) {
    for (const locale of ['en', 'hi'] as const) {
      const [exists] = await tx
        .select({ id: s.content_pages.id })
        .from(s.content_pages)
        .where(and(eq(s.content_pages.type, 'condition'), eq(s.content_pages.slug, p.slug), eq(s.content_pages.locale, locale)))
        .for('update')
      if (exists) continue
      const copy = p[locale]
      await tx
        .insert(s.content_pages)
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
          seo_keywords: copy.seo_keywords ?? null,
          status: 'published',
          needs_review: true,
          sort: p.sort,
        })
    }
  }

  if (r.textFixes?.length) {
    for (const row of await tx.select().from(s.content_pages).for('update')) {
      const patch = changedColumns(row, ['title', 'headline', 'summary', 'body', 'seo_title', 'seo_description'], r.textFixes)
      if (Object.keys(patch).length) await tx.update(s.content_pages).set({ ...patch, updated_at: now }).where(eq(s.content_pages.id, row.id))
    }
    for (const row of await tx.select().from(s.blog_posts).for('update')) {
      const patch = changedColumns(
        row,
        ['title', 'excerpt', 'content', 'content_html', 'content_text', 'toc', 'faqs', 'seo_title', 'seo_description'],
        r.textFixes,
      )
      if (Object.keys(patch).length) await tx.update(s.blog_posts).set({ ...patch, updated_at: now }).where(eq(s.blog_posts.id, row.id))
    }
  }

  await applyFieldUpdates(tx, r.fieldUpdates ?? [], now)
  await applyBodyAdditions(tx, r.bodyAdditions ?? [], now)
  await insertPosts(tx, r.newPosts ?? [], now)

  for (const [slug, patch] of Object.entries(r.pagePatches ?? {})) {
    const rows = await tx
      .select()
      .from(s.content_pages)
      .where(and(eq(s.content_pages.type, 'condition'), eq(s.content_pages.slug, slug)))
      .for('update')
    for (const row of rows) {
      const paragraph = row.locale === 'hi' ? patch.hi : patch.en
      const body = (row.body && typeof row.body === 'object' && !Array.isArray(row.body) ? row.body : {}) as { [key: string]: s.Json }
      const view = Array.isArray(body.ayurvedaView) ? (body.ayurvedaView as string[]) : []
      const related = [...row.related_slugs, ...patch.add_related.filter((x) => !row.related_slugs.includes(x))]
      if (view.includes(paragraph) && related.length === row.related_slugs.length) continue
      await tx
        .update(s.content_pages)
        .set({
          body: view.includes(paragraph) ? body : { ...body, ayurvedaView: [...view, paragraph] },
          related_slugs: related,
          updated_at: now,
        })
        .where(eq(s.content_pages.id, row.id))
    }
  }
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '') === (b ?? '')

async function applyFieldUpdates(tx: Tx, updates: FieldUpdate[], now: string) {
  for (const u of updates) {
    if (!FIELD_UPDATE_COLUMNS.includes(u.field)) continue
    if (u.table === 'content_pages') {
      if (u.field === 'excerpt') continue
      const where = and(eq(s.content_pages.type, u.type ?? 'condition'), eq(s.content_pages.slug, u.slug), eq(s.content_pages.locale, u.locale))
      const [row] = await tx.select().from(s.content_pages).where(where).for('update')
      if (!row || !same(row[u.field], u.from) || same(row[u.field], u.to)) continue
      await tx.update(s.content_pages).set({ [u.field]: u.to, updated_at: now }).where(eq(s.content_pages.id, row.id))
    } else {
      if (u.field === 'headline' || u.field === 'summary') continue
      const [row] = await tx
        .select()
        .from(s.blog_posts)
        .where(and(eq(s.blog_posts.slug, u.slug), eq(s.blog_posts.locale, u.locale)))
        .for('update')
      if (!row || !same(row[u.field], u.from) || same(row[u.field], u.to)) continue
      await tx.update(s.blog_posts).set({ [u.field]: u.to, updated_at: now }).where(eq(s.blog_posts.id, row.id))
    }
  }
}

async function applyBodyAdditions(tx: Tx, additions: BodyAddition[], now: string) {
  for (const add of additions) {
    const [row] = await tx
      .select()
      .from(s.content_pages)
      .where(and(eq(s.content_pages.type, add.type), eq(s.content_pages.slug, add.slug), eq(s.content_pages.locale, add.locale)))
      .for('update')
    if (!row) continue
    const body = (row.body && typeof row.body === 'object' && !Array.isArray(row.body) ? row.body : {}) as { [key: string]: s.Json }
    const overview = Array.isArray(body.overview) ? (body.overview as string[]) : []
    const faqs = Array.isArray(body.faqs) ? (body.faqs as { q: string; a: string }[]) : []
    const questions = new Set(faqs.map((f) => f.q.trim().toLowerCase()))
    const newOverview = (add.overview ?? []).filter((p) => !overview.includes(p))
    const newFaqs = (add.faqs ?? []).filter((f) => !questions.has(f.q.trim().toLowerCase()))
    if (!newOverview.length && !newFaqs.length) continue
    // The editor allows 12 overview paragraphs and 20 FAQs; a release never pushes a page past that.
    const next = {
      ...body,
      overview: [...overview, ...newOverview].slice(0, Math.max(12, overview.length)),
      faqs: [...faqs, ...newFaqs].slice(0, Math.max(20, faqs.length)),
    }
    await tx.update(s.content_pages).set({ body: next, updated_at: now }).where(eq(s.content_pages.id, row.id))
  }
}

async function insertPosts(tx: Tx, posts: NewPost[], now: string) {
  if (!posts.length) return
  // Posts are by the clinic's doctor; review is left to the doctor in the admin panel.
  const [first] = await tx.select({ id: s.doctors.id }).from(s.doctors).orderBy(s.doctors.sort).limit(1)
  const author = first?.id ?? null
  const categoryRows = await tx.select({ id: s.blog_categories.id, slug: s.blog_categories.slug }).from(s.blog_categories)
  const categories = new Map(categoryRows.map((c) => [c.slug, c.id]))
  const slugs = [...new Set(posts.map((p) => p.slug))]
  const publishedAt = (slug: string) => new Date(Date.parse(now) - (slugs.length - slugs.indexOf(slug)) * 60_000).toISOString()
  for (const { categories: categorySlugs, ...p } of posts) {
    const [exists] = await tx
      .select({ id: s.blog_posts.id })
      .from(s.blog_posts)
      .where(and(eq(s.blog_posts.slug, p.slug), eq(s.blog_posts.locale, p.locale)))
      .for('update')
    if (exists) continue
    const postId = randomUUID()
    await tx
      .insert(s.blog_posts)
      .values({
        ...p,
        id: postId,
        published_at: p.published_at ?? publishedAt(p.slug),
        seo_keywords: p.seo_keywords ?? null,
        author_id: author,
        reviewed_by: null,
        reviewed_at: null,
        status: 'published',
        created_at: now,
        updated_at: now,
      })
    const links = categorySlugs.map((slug) => categories.get(slug)).filter((id): id is string => Boolean(id))
    if (links.length) await tx.insert(s.blog_post_categories).values(links.map((category_id) => ({ post_id: postId, category_id })))
  }
}

/**
 * Applies every release not yet recorded, each in its own transaction. Returns the ids applied.
 * Each transaction first locks the list of applied ids and checks it again, so two deploys running
 * at once apply a release only once.
 */
export async function applyContentReleases(db: Conn, releases: ContentRelease[] = RELEASES): Promise<string[]> {
  const done = new Set(await appliedIds(db))
  const applied: string[] = []
  for (const release of releases) {
    if (done.has(release.id)) continue
    const ran = await withTx(db, async (tx) => {
      const current = await appliedIds(tx, true)
      if (current.includes(release.id)) return false
      await applyRelease(tx, release)
      const ids = [...new Set([...current, ...done, ...applied, release.id])]
      await tx
        .insert(s.settings)
        .values({ key: SETTING_KEY, value: ids })
        .onDuplicateKeyUpdate({ set: { value: ids, updated_at: new Date().toISOString() } })
      return true
    })
    if (ran) applied.push(release.id)
  }
  return applied
}
