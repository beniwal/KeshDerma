import { describe, expect, it } from 'vitest'
import { canPublish, isValidConsentDate, normalizeScopes, publishGaps, type CaseConsentFields } from '@/app/admin/(protected)/results/consent'

const complete: CaseConsentFields = {
  consent_on_file: true,
  consent_date: '2026-11-01',
  consent_scope: ['website'],
  consent_doc_path: 'consents/2026-11/form.pdf',
  consent_withdrawn_at: null,
  before_private_path: 'results/2026-11/before.webp',
  after_private_path: 'results/2026-11/after.webp',
}

describe('publishGaps (mirrors results_publish_requires_consent)', () => {
  it('allows publishing only when every requirement is met', () => {
    expect(publishGaps(complete)).toEqual([])
    expect(canPublish(complete)).toBe(true)
  })

  it('lists everything missing on a new case', () => {
    expect(
      publishGaps({
        consent_on_file: false,
        consent_date: null,
        consent_scope: [],
        consent_doc_path: null,
        consent_withdrawn_at: null,
        before_private_path: null,
        after_private_path: null,
      }),
    ).toEqual(['consent_on_file', 'consent_date', 'consent_doc', 'scope_website', 'before_photo', 'after_photo'])
  })

  it.each([
    ['consent_on_file', { consent_on_file: false }],
    ['consent_date', { consent_date: null }],
    ['consent_doc', { consent_doc_path: null }],
    ['scope_website', { consent_scope: ['social'] }],
    ['before_photo', { before_private_path: null }],
    ['after_photo', { after_private_path: null }],
  ] as const)('blocks publishing without %s', (gap, patch) => {
    expect(publishGaps({ ...complete, ...patch })).toEqual([gap])
    expect(canPublish({ ...complete, ...patch })).toBe(false)
  })

  it('never allows publishing after consent was withdrawn', () => {
    expect(publishGaps({ ...complete, consent_withdrawn_at: '2026-11-05T10:00:00Z' })).toEqual(['withdrawn'])
  })
})

describe('consent inputs', () => {
  it('keeps known scopes only, once, in order', () => {
    expect(normalizeScopes(['social', 'website', 'website', 'print'])).toEqual(['website', 'social'])
    expect(normalizeScopes([])).toEqual([])
  })

  it('accepts real past dates only', () => {
    expect(isValidConsentDate('2026-11-01', '2026-11-10')).toBe(true)
    expect(isValidConsentDate('2026-11-10', '2026-11-10')).toBe(true)
    expect(isValidConsentDate('2026-11-11', '2026-11-10')).toBe(false)
    expect(isValidConsentDate('2026-02-30', '2026-11-10')).toBe(false)
    expect(isValidConsentDate('1999-12-31', '2026-11-10')).toBe(false)
    expect(isValidConsentDate('01/11/2026', '2026-11-10')).toBe(false)
  })
})
