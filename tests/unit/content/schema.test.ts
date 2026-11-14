import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  cleanBody,
  consultationServiceFor,
  contentBodySchema,
  groupByBrand,
  isValidSlug,
  normalizeBody,
  pageFieldsSchema,
  parseBody,
  parseSlugList,
  selfColumnIndex,
} from '@/components/content/schema'

describe('isValidSlug', () => {
  it('accepts lowercase words joined by single hyphens', () => {
    expect(isValidSlug('hair-fall')).toBe(true)
    expect(isValidSlug('acne')).toBe(true)
    expect(isValidSlug('shiro-abhyanga-lepa')).toBe(true)
  })
  it('rejects what the database check constraint rejects', () => {
    for (const bad of ['', 'Hair-Fall', 'hair_fall', 'hair--fall', '-acne', 'acne-', 'बाल', 'a b']) expect(isValidSlug(bad)).toBe(false)
    expect(isValidSlug('a'.repeat(81))).toBe(false)
  })
})

describe('cleanBody', () => {
  it('trims text, drops blank rows and empty sections, and removes unknown keys', () => {
    const body = cleanBody({
      alternateName: '  Khalitya ',
      overview: ['  First paragraph. ', '', '   '],
      symptoms: [],
      approach: [
        { title: ' Step ', text: ' Do this ' },
        { title: '', text: '' },
      ],
      faqs: [{ q: '', a: '' }],
      duration: '   ',
      bogus: 'x',
    })
    expect(body).toEqual({
      alternateName: 'Khalitya',
      overview: ['First paragraph.'],
      approach: [{ title: 'Step', text: 'Do this' }],
    })
  })
  it('keeps half-filled rows so validation can point at them', () => {
    expect(cleanBody({ faqs: [{ q: 'Is it safe?', a: ' ' }] })).toEqual({ faqs: [{ q: 'Is it safe?', a: '' }] })
  })
  it('treats non-objects as an empty body', () => {
    expect(cleanBody(null)).toEqual({})
    expect(cleanBody('text')).toEqual({})
    expect(cleanBody([1, 2])).toEqual({})
  })
})

describe('parseBody', () => {
  it('accepts a complete condition body', () => {
    const r = parseBody({
      alternateName: 'Darunaka',
      overview: ['Dandruff is common.'],
      symptoms: ['Flakes'],
      causes: ['Yeast'],
      redFlags: ['Thick silvery patches'],
      approach: [{ title: 'Examine', text: 'Check the scalp.' }],
      comparison: {
        title: 'Dandruff or psoriasis?',
        columns: [
          { name: 'Dandruff', points: ['Fine flakes'] },
          { name: 'Scalp psoriasis', points: ['Thick scales'] },
        ],
      },
      faqs: [{ q: 'Is it contagious?', a: 'No.' }],
    })
    expect(r.success).toBe(true)
  })
  it('reports a question without an answer at its path', () => {
    const r = parseBody({ faqs: [{ q: 'Is it safe?', a: '' }] })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].path).toEqual(['faqs', 0, 'a'])
  })
  it('needs at least two comparison columns, each with a point', () => {
    const one = parseBody({ comparison: { title: 'X or Y?', columns: [{ name: 'X', points: ['a'] }] } })
    expect(one.success).toBe(false)
    const noPoints = parseBody({ comparison: { title: 'X or Y?', columns: [{ name: 'X', points: ['a'] }, { name: 'Y', points: [] }] } })
    expect(noPoints.success).toBe(false)
  })
  it('rejects over-long items', () => {
    expect(parseBody({ symptoms: ['x'.repeat(501)] }).success).toBe(false)
  })
})

describe('normalizeBody', () => {
  it('keeps well-formed parts and silently drops malformed ones', () => {
    const body = normalizeBody({
      overview: ['Ok', 42, null],
      approach: [{ title: 'A', text: 'B' }, { title: 'Only a title' }, 'junk'],
      faqs: [{ q: 'Q?', a: '' }, { q: 'Q2?', a: 'A2' }],
      comparison: { title: 'Lonely', columns: [{ name: 'One', points: ['p'] }, { name: '', points: [] }] },
    })
    expect(body).toEqual({
      overview: ['Ok'],
      approach: [{ title: 'A', text: 'B' }],
      faqs: [{ q: 'Q2?', a: 'A2' }],
    })
  })
  it('never throws on unexpected input', () => {
    expect(normalizeBody(undefined)).toEqual({})
    expect(normalizeBody({ faqs: 'nope', comparison: [] })).toEqual({})
  })
})

describe('pageFieldsSchema', () => {
  const valid = {
    type: 'condition',
    slug: 'acne',
    locale: 'en',
    brand: 'derma',
    title: 'Acne',
    headline: 'Acne treatment in {city}',
    summary: '',
    icon: 'circle-dot',
    hero_image: '',
    related_slugs: ['mukha-lepa'],
    seo_title: '',
    seo_description: '',
    sort: '50',
  }
  it('coerces the sort order and turns empty optional text into null', () => {
    const r = pageFieldsSchema.parse(valid)
    expect(r.sort).toBe(50)
    expect(r.summary).toBeNull()
    expect(r.hero_image).toBeNull()
    expect(r.headline).toBe('Acne treatment in {city}')
  })
  it('validates the slug, icon and image URL', () => {
    expect(pageFieldsSchema.safeParse({ ...valid, slug: 'Acne Treatment' }).success).toBe(false)
    expect(pageFieldsSchema.safeParse({ ...valid, icon: 'rocket' }).success).toBe(false)
    expect(pageFieldsSchema.safeParse({ ...valid, icon: '' }).success).toBe(true)
    expect(pageFieldsSchema.safeParse({ ...valid, hero_image: 'javascript:alert(1)' }).success).toBe(false)
    expect(pageFieldsSchema.safeParse({ ...valid, hero_image: '/brand/og.webp' }).success).toBe(true)
    expect(pageFieldsSchema.safeParse({ ...valid, locale: 'fr' }).success).toBe(false)
  })
})

describe('helpers', () => {
  it('parseSlugList splits, lowercases, de-duplicates and drops the page itself', () => {
    expect(parseSlugList('nasya, Shirodhara\nnasya  acne', 'acne')).toEqual(['nasya', 'shirodhara'])
    expect(parseSlugList('')).toEqual([])
  })
  it('consultationServiceFor maps the care line to the booking service', () => {
    expect(consultationServiceFor('kesh')).toBe('hair-consultation')
    expect(consultationServiceFor('derma')).toBe('skin-consultation')
    expect(consultationServiceFor('both')).toBeUndefined()
  })
  it('selfColumnIndex finds the comparison column describing the page', () => {
    const cols = (...names: string[]) => names.map((name) => ({ name }))
    expect(selfColumnIndex('Acne', cols('Acne', 'Rosacea', 'Folliculitis'))).toBe(0)
    expect(selfColumnIndex('Pigmentation & Melasma', cols('Melasma', 'Sun spots and freckles'))).toBe(0)
    expect(selfColumnIndex('Psoriasis', cols('Eczema', 'Psoriasis'))).toBe(1)
    expect(selfColumnIndex('Hair Fall', cols('Telogen effluvium', 'Androgenetic (pattern) hair loss', 'Alopecia areata'))).toBe(-1)
    expect(selfColumnIndex('रूसी (डैंड्रफ़)', cols('रूसी (डैंड्रफ़)', 'स्कैल्प सोरायसिस'))).toBe(0)
  })
  it('groupByBrand keeps order within each care line', () => {
    const g = groupByBrand([
      { brand: 'derma' as const, slug: 'a' },
      { brand: 'kesh' as const, slug: 'b' },
      { brand: 'derma' as const, slug: 'c' },
    ])
    expect(g.derma.map((x) => x.slug)).toEqual(['a', 'c'])
    expect(g.kesh.map((x) => x.slug)).toEqual(['b'])
    expect(g.both).toEqual([])
  })
})

describe('seeded content (src/lib/db/seed/starter.json)', () => {
  type SeedPage = { type: string; slug: string; locale: string; headline: string | null; seo_title: string | null; body: unknown; status: string; needs_review: boolean }
  const starter = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../src/lib/db/seed/starter.json'), 'utf8')) as { content_pages: SeedPage[] }
  const rows = starter.content_pages.filter((p) => p.type === 'condition' || p.type === 'treatment')
  const bodies = rows.map((r) => r.body)

  it('has 8 conditions and 6 treatments in both English and Hindi, all published and awaiting review', () => {
    expect(rows).toHaveLength(28)
    const count = (type: string, locale: string) => rows.filter((r) => r.type === type && r.locale === locale).length
    expect([count('condition', 'en'), count('condition', 'hi'), count('treatment', 'en'), count('treatment', 'hi')]).toEqual([8, 8, 6, 6])
    for (const r of rows) expect([r.status, r.needs_review], `${r.type}/${r.slug}/${r.locale}`).toEqual(['published', true])
  })

  it('every body passes the editor schema unchanged', () => {
    expect(bodies).toHaveLength(28)
    for (const body of bodies) {
      const r = contentBodySchema.safeParse(body)
      expect(r.success, JSON.stringify(r.error?.issues.slice(0, 2))).toBe(true)
      expect(normalizeBody(body)).toEqual(body)
    }
  })

  it('every page has 3–5 FAQs and a duration note', () => {
    for (const body of bodies as { faqs: unknown[]; duration?: string }[]) {
      expect(body.faqs.length).toBeGreaterThanOrEqual(3)
      expect(body.faqs.length).toBeLessThanOrEqual(5)
      expect(typeof body.duration).toBe('string')
    }
  })

  it('makes no cure or guarantee claims in English copy', () => {
    const english = JSON.stringify(rows.filter((r) => r.locale === 'en'))
    expect(english).not.toMatch(/\b(guaranteed? (cure|results?)|permanent cure is possible|100% (cure|results?))\b/i)
    expect(english).toMatch(/Results vary from person to person/)
  })

  it('uses {city} in every headline and SEO title', () => {
    for (const r of rows) {
      expect(r.headline, `${r.slug}/${r.locale}`).toContain('{city}')
      expect(r.seo_title, `${r.slug}/${r.locale}`).toContain('{city}')
    }
  })
})
