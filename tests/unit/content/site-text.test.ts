/**
 * Website text editing rules (src/lib/site-text/shape.ts):
 *  - every string and list in the message files, in both languages, passes its own check, so
 *    saving a section unchanged never fails
 *  - placeholders the website fills in must stay ones the original uses
 *  - lists are tidied (blank rows dropped, identifiers filled in) and stale edits are ignored
 */
import { describe, expect, it } from 'vitest'
import { baseMessages } from '@/i18n/messages'
import { applyOverrides, checkValue, getAt, unitsOf, type Unit } from '@/lib/site-text/shape'
import { postnominals } from '@/lib/postnominals'

const units = unitsOf(baseMessages.en)
const byKey = new Map(units.map((u) => [u.key, u]))
const unit = (key: string) => byKey.get(key)!

describe('message files', () => {
  it('has editable units', () => {
    expect(units.length).toBeGreaterThan(1000)
    expect(unit('home.hero.lead')?.type).toBe('text')
    expect(unit('home.faq.items')).toMatchObject({ type: 'list', item: { type: 'object' } })
  })

  for (const locale of ['en', 'hi'] as const) {
    it(`every ${locale} value passes its own check unchanged`, () => {
      const failures: string[] = []
      for (const u of units) {
        const value = getAt(baseMessages[locale], u.key)
        const checked = checkValue(u, value)
        if (!checked.ok) failures.push(`${u.key}: ${checked.error}`)
        else if (JSON.stringify(checked.value) !== JSON.stringify(value)) failures.push(`${u.key}: changed when tidied`)
      }
      expect(failures).toEqual([])
    })
  }

  it('reads list item fields, including nested lines and the tests page identifiers', () => {
    const sections = unit('pages.privacy.sections') as Extract<Unit, { type: 'list' }>
    expect(sections.item).toEqual({
      type: 'object',
      fields: [
        { name: 'title', kind: 'text' },
        { name: 'body', kind: 'lines' },
        { name: 'items', kind: 'lines' },
      ],
    })
    const tests = unit('pages.tests.items') as Extract<Unit, { type: 'list' }>
    expect(tests.item.type === 'object' && tests.item.fields.slice(0, 2)).toEqual([
      { name: 'key', kind: 'id' },
      { name: 'brand', kind: 'brand' },
    ])
    const research = unit('pages.doctor.research') as Extract<Unit, { type: 'list' }>
    expect(research.item.type === 'object' && research.item.fields[0]).toEqual({ name: 'value', kind: 'number' })
  })
})

describe('checking an edit', () => {
  it('keeps known placeholders and the spacing of single strings', () => {
    expect(checkValue(unit('pages.doctor.experience'), 'Over {count} years ')).toEqual({ ok: true, value: 'Over {count} years ' })
    expect(checkValue(unit('pages.doctor.experience'), '   ')).toEqual({ ok: true, value: '' })
  })

  it('rejects placeholders the original does not use', () => {
    const res = checkValue(unit('pages.doctor.experience'), '{years}+ years')
    expect(res.ok).toBe(false)
    expect(!res.ok && res.error).toContain('{count}')
    expect(checkValue(unit('home.hero.lead'), 'Hello {name}').ok).toBe(false)
  })

  it('allows one “|” in plural text only', () => {
    expect(checkValue(unit('blog.list.postCount'), '{count} post|{count} posts').ok).toBe(true)
    expect(checkValue(unit('blog.list.postCount'), '{count} posts').ok).toBe(true)
    expect(checkValue(unit('blog.list.postCount'), 'a|b|c').ok).toBe(false)
    expect(checkValue(unit('home.hero.lead'), 'Hair | skin').ok).toBe(false)
  })

  it('drops blank rows and lines from lists', () => {
    expect(checkValue(unit('pages.doctor.awards'), ['First', '  ', 'Second '])).toEqual({ ok: true, value: ['First', 'Second'] })
    expect(checkValue(unit('home.faq.items'), [{ q: 'Q?', a: 'A.' }, { q: '', a: ' ' }])).toEqual({ ok: true, value: [{ q: 'Q?', a: 'A.' }] })
  })

  it('fills in a missing identifier from the title and refuses duplicates', () => {
    const tests = unit('pages.tests.items')
    const row = { key: '', brand: 'kesh', title: 'Scalp Check-up', what: 'w', why: 'y', duration: '5 min' }
    const res = checkValue(tests, [row])
    expect(res.ok && (res.value as { key: string }[])[0].key).toBe('scalp-check-up')
    expect(checkValue(tests, [{ ...row, key: 'Bad Key' }]).ok).toBe(false)
    expect(checkValue(tests, [{ ...row, key: 'same' }, { ...row, key: 'same' }]).ok).toBe(false)
    expect(checkValue(tests, [{ ...row, brand: 'other' }]).ok).toBe(false)
  })

  it('needs whole numbers for research figures', () => {
    expect(checkValue(unit('pages.doctor.research'), [{ value: '15', label: 'papers' }]).ok).toBe(true)
    expect(checkValue(unit('pages.doctor.research'), [{ value: 'many', label: 'papers' }]).ok).toBe(false)
  })
})

describe('laying edits over the files', () => {
  it('replaces edited values and leaves the rest shared', () => {
    const out = applyOverrides(baseMessages.en, byKey, [
      ['home.hero.lead', 'New lead'],
      ['pages.doctor.awards', ['One award']],
    ])
    expect(out.home.hero.lead).toBe('New lead')
    expect(out.pages.doctor.awards).toEqual(['One award'])
    expect(out.blog).toBe(baseMessages.en.blog)
    expect(baseMessages.en.home.hero.lead).not.toBe('New lead')
  })

  it('skips edits for keys that no longer exist or no longer fit', () => {
    const out = applyOverrides(baseMessages.en, byKey, [
      ['home.gone', 'x'],
      ['home.hero.lead', ['not', 'text']],
      ['pages.doctor.experience', '{unknown}'],
    ])
    expect(out).toBe(baseMessages.en)
  })
})

describe('degrees under the name', () => {
  it('drops the subject and lists diplomas after degrees', () => {
    expect(postnominals(['B.A.M.S.', 'M.D. (Roga Nidana)', 'P.G.D.Y.N.', 'Ph.D. (Roga Nidana)'])).toBe('B.A.M.S., M.D., Ph.D., P.G.D.Y.N.')
    expect(postnominals([])).toBe('')
  })
})
