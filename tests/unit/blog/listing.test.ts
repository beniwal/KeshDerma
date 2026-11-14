import { describe, expect, it } from 'vitest'
import { bookingServiceFor, FIRST_PAGE_SIZE, hasDevanagari, hashString, PAGE_SIZE, paginate, postBrand } from '@/lib/blog/listing'
import { istLocalToIso, parseTags, resolvePublishState } from '@/lib/blog/publishing'

describe('paginate', () => {
  it('puts a featured post plus one row on page 1, then full pages', () => {
    expect(paginate(0, 1)).toEqual({ start: 0, end: 0, page: 1, pages: 1 })
    expect(paginate(FIRST_PAGE_SIZE, 1)).toEqual({ start: 0, end: FIRST_PAGE_SIZE, page: 1, pages: 1 })
    const total = FIRST_PAGE_SIZE + PAGE_SIZE + 1
    expect(paginate(total, 1).pages).toBe(3)
    expect(paginate(total, 2)).toEqual({ start: FIRST_PAGE_SIZE, end: FIRST_PAGE_SIZE + PAGE_SIZE, page: 2, pages: 3 })
    expect(paginate(total, 3)).toEqual({ start: FIRST_PAGE_SIZE + PAGE_SIZE, end: total, page: 3, pages: 3 })
  })
  it('clamps out-of-range and invalid pages', () => {
    expect(paginate(5, 99).page).toBe(2)
    expect(paginate(5, 0).page).toBe(1)
    expect(paginate(5, 1.5).page).toBe(1)
  })
})

describe('post brand and booking link', () => {
  it('uses the first hair or skin category', () => {
    expect(postBrand([{ brand: 'both' }, { brand: 'derma' }, { brand: 'kesh' }])).toBe('derma')
    expect(postBrand([{ brand: 'both' }])).toBe('both')
    expect(postBrand([])).toBe('both')
  })
  it('maps brands to consultation services', () => {
    expect(bookingServiceFor('kesh')).toBe('hair-consultation')
    expect(bookingServiceFor('derma')).toBe('skin-consultation')
    expect(bookingServiceFor('both')).toBeNull()
  })
  it('hashes deterministically and detects Devanagari', () => {
    expect(hashString('acne')).toBe(hashString('acne'))
    expect(hashString('acne')).not.toBe(hashString('acne-2'))
    expect(hasDevanagari('मुँहासे और आहार')).toBe(true)
    expect(hasDevanagari('Acne and diet')).toBe(false)
  })
})

describe('publishing rules', () => {
  const now = new Date('2026-11-10T06:00:00Z') // 11:30 IST

  it('converts IST datetime-local values to UTC', () => {
    expect(istLocalToIso('2026-11-10T11:30')).toBe('2026-11-10T06:00:00.000Z')
    expect(istLocalToIso('not a date')).toBeNull()
  })
  it('publishes now when no time is given and keeps an existing publish time', () => {
    expect(resolvePublishState({ status: 'published', publishedAtLocal: '', existingPublishedAt: null, now })).toEqual({ ok: true, status: 'published', publishedAt: now.toISOString() })
    expect(resolvePublishState({ status: 'published', publishedAtLocal: '', existingPublishedAt: '2026-09-01T04:30:00.000Z', now })).toMatchObject({ publishedAt: '2026-09-01T04:30:00.000Z' })
  })
  it('refuses a future time for Published and a past time for Scheduled', () => {
    expect(resolvePublishState({ status: 'published', publishedAtLocal: '2026-11-12T10:00', existingPublishedAt: null, now })).toMatchObject({ ok: false, field: 'published_at' })
    expect(resolvePublishState({ status: 'scheduled', publishedAtLocal: '2026-11-09T10:00', existingPublishedAt: null, now })).toMatchObject({ ok: false })
    expect(resolvePublishState({ status: 'scheduled', publishedAtLocal: '', existingPublishedAt: null, now })).toMatchObject({ ok: false })
    expect(resolvePublishState({ status: 'scheduled', publishedAtLocal: '2026-11-12T10:00', existingPublishedAt: null, now })).toEqual({ ok: true, status: 'scheduled', publishedAt: '2026-11-12T04:30:00.000Z' })
  })
  it('keeps drafts as drafts', () => {
    expect(resolvePublishState({ status: 'draft', publishedAtLocal: '', existingPublishedAt: null, now })).toEqual({ ok: true, status: 'draft', publishedAt: null })
  })
  it('normalises tags to unique slugs', () => {
    expect(parseTags('Hair Fall, acne , hair-fall,\nPigmentation_Melasma, !!, ')).toEqual(['hair-fall', 'acne', 'pigmentation-melasma'])
    expect(parseTags(Array.from({ length: 30 }, (_, i) => `t${i}`).join(','))).toHaveLength(20)
  })
})
