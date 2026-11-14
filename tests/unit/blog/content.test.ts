import { describe, expect, it } from 'vitest'
import {
  assignHeadingIds,
  cleanFaqs,
  countWords,
  docToText,
  excerptFromText,
  extractToc,
  isReservedSlug,
  isSafeHref,
  isValidSlug,
  readingMinutes,
  sanitizeDoc,
  slugify,
} from '@/lib/blog/content'

describe('slugify', () => {
  it('lowercases, strips punctuation and joins words with dashes', () => {
    expect(slugify('Hair Fall in Monsoon: An Ayurvedic Guide')).toBe('hair-fall-in-monsoon-an-ayurvedic-guide')
    expect(slugify('  Acne & Diet — What Really Helps?  ')).toBe('acne-and-diet-what-really-helps')
  })
  it('removes diacritics and apostrophes', () => {
    expect(slugify('Café Prakriti’s Guide')).toBe('cafe-prakritis-guide')
  })
  it('returns an empty string for text with no Latin letters (Hindi titles)', () => {
    expect(slugify('बालों का झड़ना')).toBe('')
  })
  it('limits length at a word boundary', () => {
    const s = slugify('one two three four five six seven eight nine ten eleven twelve', 30)
    expect(s.length).toBeLessThanOrEqual(30)
    expect(s.endsWith('-')).toBe(false)
    expect(isValidSlug(s)).toBe(true)
  })
  it('produces slugs that satisfy the database pattern', () => {
    for (const t of ['Dandruff vs. Scalp Psoriasis', 'What to expect at Shirodhara?', '10 tips']) {
      expect(isValidSlug(slugify(t))).toBe(true)
    }
    expect(isValidSlug('Bad Slug')).toBe(false)
    expect(isValidSlug('double--dash')).toBe(false)
    expect(isReservedSlug('search')).toBe(true)
  })
})

describe('reading time', () => {
  it('counts words and rounds up at 200 wpm, minimum one minute', () => {
    expect(countWords('one two  three\nfour — five')).toBe(5)
    expect(readingMinutes('')).toBe(1)
    expect(readingMinutes(Array.from({ length: 200 }, () => 'word').join(' '))).toBe(1)
    expect(readingMinutes(Array.from({ length: 201 }, () => 'word').join(' '))).toBe(2)
    expect(readingMinutes(Array.from({ length: 1000 }, () => 'word').join(' '))).toBe(5)
  })
  it('is a little slower for Hindi', () => {
    const text = Array.from({ length: 340 }, () => 'शब्द').join(' ')
    expect(readingMinutes(text, 'hi')).toBe(2)
    expect(readingMinutes(text, 'en')).toBe(2)
    expect(readingMinutes(Array.from({ length: 360 }, () => 'शब्द').join(' '), 'hi')).toBe(3)
  })
})

describe('table of contents', () => {
  const doc = sanitizeDoc({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why hair falls more in monsoon' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Humidity…' }] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Scalp care' }] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Scalp care' }] },
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Main' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'बालों की देखभाल' }] },
    ],
  })
  const withIds = assignHeadingIds(doc)
  const toc = extractToc(withIds)

  it('extracts H2/H3 headings with unique ids', () => {
    expect(toc).toEqual([
      { id: 'why-hair-falls-more-in-monsoon', text: 'Why hair falls more in monsoon', level: 2 },
      { id: 'scalp-care', text: 'Scalp care', level: 3 },
      { id: 'scalp-care-2', text: 'Scalp care', level: 3 },
      { id: 'main-section', text: 'Main', level: 2 },
      { id: 'section-5', text: 'बालों की देखभाल', level: 2 },
    ])
  })
  it('clamps H1 to H2 and H4+ to H3', () => {
    const d = sanitizeDoc({ type: 'doc', content: [{ type: 'heading', attrs: { level: 5 }, content: [{ type: 'text', text: 'x' }] }] })
    expect(d.content?.[0].attrs?.level).toBe(3)
  })
})

describe('sanitizeDoc', () => {
  it('unwraps unknown nodes but keeps their text', () => {
    const d = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell text' }] }] }] }] },
        { type: 'iframe', attrs: { src: 'https://evil.example' } },
        { type: 'paragraph', content: [{ type: 'mention', content: [{ type: 'text', text: '@doctor' }] }] },
      ],
    })
    expect(d).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Cell text' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '@doctor' }] },
      ],
    })
  })
  it('drops unknown marks and unsafe links', () => {
    const d = sanitizeDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'bold' }, { type: 'highlight' }] },
            { type: 'text', text: 'b', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
            { type: 'text', text: 'c', marks: [{ type: 'link', attrs: { href: 'https://example.org/x' } }] },
            { type: 'text', text: 'd', marks: [{ type: 'link', attrs: { href: '/en/book' } }] },
          ],
        },
      ],
    })
    const [a, b, c, dd] = d.content![0].content!
    expect(a.marks).toEqual([{ type: 'bold' }])
    expect(b.marks).toBeUndefined()
    expect(c.marks).toEqual([{ type: 'link', attrs: { href: 'https://example.org/x', target: '_blank', rel: 'noopener noreferrer' } }])
    expect(dd.marks).toEqual([{ type: 'link', attrs: { href: '/en/book', target: null, rel: null } }])
  })
  it('removes images with unsafe sources and wraps stray text in paragraphs', () => {
    const d = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'data:image/png;base64,xx' } },
        { type: 'image', attrs: { src: 'https://cdn.example/a.webp', alt: 'Scalp', onerror: 'x()' } },
        { type: 'text', text: 'loose' },
      ],
    })
    expect(d.content).toEqual([
      { type: 'image', attrs: { src: 'https://cdn.example/a.webp', alt: 'Scalp', title: null } },
      { type: 'paragraph', content: [{ type: 'text', text: 'loose' }] },
    ])
  })
  it('keeps lists, callouts and quotes valid', () => {
    const d = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'bulletList', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'not wrapped' }] }] },
        { type: 'callout', attrs: { tone: 'weird' }, content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Tip' }] }] },
        { type: 'blockquote', content: [] },
      ],
    })
    expect(d.content).toEqual([
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'not wrapped' }] }] }] },
      { type: 'callout', attrs: { tone: 'note' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tip' }] }] },
    ])
  })
  it('never returns an empty document', () => {
    expect(sanitizeDoc(null)).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(sanitizeDoc({ type: 'doc', content: 'nope' })).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
  })
})

describe('helpers', () => {
  it('extracts plain text per block', () => {
    const d = sanitizeDoc({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'One' }] }] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Line' }, { type: 'hardBreak' }, { type: 'text', text: 'two' }] },
      ],
    })
    expect(docToText(d)).toBe('Title\nOne\nLine two')
  })
  it('validates hrefs', () => {
    expect(isSafeHref('#faq')).toBe(true)
    expect(isSafeHref('//evil.example')).toBe(false)
    expect(isSafeHref('mailto:care@example.com')).toBe(true)
    expect(isSafeHref('vbscript:x')).toBe(false)
  })
  it('builds excerpts at word boundaries', () => {
    expect(excerptFromText('Short text.')).toBe('Short text.')
    const e = excerptFromText('word '.repeat(100), 50)
    expect(e.length).toBeLessThanOrEqual(51)
    expect(e.endsWith('…')).toBe(true)
  })
  it('cleans FAQs', () => {
    expect(cleanFaqs([{ q: ' Q ', a: ' A ' }, { q: '', a: 'x' }, 'bad'])).toEqual([{ q: 'Q', a: 'A' }])
  })
})
