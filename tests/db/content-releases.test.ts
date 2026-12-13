/**
 * Content releases (src/lib/db/seed/releases.ts), against a throwaway database seeded with the
 * starter content, as the live site was:
 *  - every new page passes the same validation as the admin page editor, in both languages
 *  - applying a release adds the pages, the doctor's details and video-only services, once
 *  - a second run changes nothing, and staff edits to the doctor are never overwritten
 */
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { blog_posts, content_pages, doctors, services, settings } from '@/lib/db/schema'
import { PLACEHOLDER_PHONE, RELEASES, applyContentReleases } from '@/lib/db/seed/releases'
import { contentBodySchema, pageFieldsSchema } from '@/components/content/schema'
import { withCity } from '@/lib/seo/metadata'
import { createTestDb } from '../support/db'

const db = await createTestDb()
const release = RELEASES[0]
const allIds = RELEASES.map((r) => r.id)
const newPages = release.newPages ?? []
const pagePatches = release.pagePatches ?? {}

describe('release content', () => {
  for (const page of newPages) {
    for (const locale of ['en', 'hi'] as const) {
      it(`${page.slug} (${locale}) is a valid page`, () => {
        const copy = page[locale]
        const fields = pageFieldsSchema.safeParse({
          type: 'condition',
          slug: page.slug,
          locale,
          brand: page.brand,
          title: copy.title,
          headline: copy.headline,
          summary: copy.summary,
          icon: page.icon,
          hero_image: '',
          related_slugs: page.related_slugs,
          seo_title: copy.seo_title,
          seo_description: copy.seo_description,
          sort: page.sort,
        })
        expect(fields.error?.issues ?? []).toEqual([])
        const body = contentBodySchema.safeParse(copy.body)
        expect(body.error?.issues ?? []).toEqual([])
        // Titles read naturally for an online practice once "{city}" is substituted.
        expect(withCity(copy.headline, null)).not.toContain('{city}')
      })
    }
  }

  it('links only to pages that exist', async () => {
    const existing = new Set((await db.select({ slug: content_pages.slug }).from(content_pages)).map((r) => r.slug))
    for (const p of newPages) existing.add(p.slug)
    for (const p of newPages) for (const slug of p.related_slugs) expect(existing, `${p.slug} → ${slug}`).toContain(slug)
  })
})

describe('applyContentReleases', () => {
  it('applies the release once', async () => {
    expect(await applyContentReleases(db)).toEqual(allIds)
    expect(await applyContentReleases(db)).toEqual([])

    const [doctor] = await db.select().from(doctors)
    expect(doctor!.name.en).toBe('Dr. Devendra Singh')
    expect(doctor!.photo_url).toMatch(/^\/images\/doctor\//)

    for (const svc of await db.select().from(services).where(eq(services.show_online, true))) expect(svc.modes).toEqual(['video'])

    const urticaria = await db
      .select()
      .from(content_pages)
      .where(and(eq(content_pages.slug, 'urticaria'), eq(content_pages.type, 'condition')))
    expect(urticaria.map((p) => p.locale).sort()).toEqual(['en', 'hi'])
    expect(urticaria.every((p) => p.status === 'published' && p.needs_review)).toBe(true)

    const hairFall = await db.select().from(content_pages).where(eq(content_pages.slug, 'hair-fall'))
    for (const row of hairFall) {
      const view = (row.body as { ayurvedaView: string[] }).ayurvedaView
      expect(view.filter((p) => p === pagePatches['hair-fall'][row.locale]).length).toBe(1)
    }

    // Online only: no page or post still talks of in-clinic care, clinic visits or paying at the clinic.
    const stored = JSON.stringify([await db.select().from(content_pages), await db.select().from(blog_posts)])
    for (const phrase of ['in-clinic', 'In-clinic', 'pay at the clinic', 'visit the clinic', 'arrive a little before', 'follow-up visits', 'क्लिनिक में मुख लेप', 'क्लिनिक पर भुगतान', 'क्लिनिक आना']) {
      expect(stored, phrase).not.toContain(phrase)
    }

    const [recorded] = await db.select().from(settings).where(eq(settings.key, 'content_releases'))
    expect(recorded?.value).toEqual(allIds)
  })

  it('never overwrites a doctor that staff have edited', async () => {
    await db.update(doctors).set({ name: { en: 'Dr. Devendra', hi: 'डॉ. देवेंद्र' }, photo_url: null })
    await db.update(settings).set({ value: [] }).where(eq(settings.key, 'content_releases'))
    await db.update(doctors).set({ name: { en: 'Dr. D. Singh (edited)' } })
    await applyContentReleases(db)
    expect((await db.select().from(doctors))[0]!.name.en).toBe('Dr. D. Singh (edited)')
  })

  it("sets the clinic's number only over the placeholder", async () => {
    const clinicRow = async () => (await db.select().from(settings).where(eq(settings.key, 'clinic')))[0]!.value as { phone: string; whatsapp: string }
    const contact = RELEASES.find((r) => r.clinicContact)!
    await db.update(settings).set({ value: { ...(await clinicRow()), phone: PLACEHOLDER_PHONE, whatsapp: '+919811122233' } }).where(eq(settings.key, 'clinic'))
    expect(await applyContentReleases(db, [{ ...contact, id: 'contact-test' }])).toEqual(['contact-test'])
    expect((await clinicRow()).phone).toBe('+919667112306')
    expect((await clinicRow()).whatsapp).toBe('+919811122233')
  })
})
