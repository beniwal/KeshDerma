import { describe, expect, it } from 'vitest'
import { FEEDBACK_LIMITS, multiLine, normalizeRef, oneLine, parseFeedback } from '@/components/feedback/feedback-input'

function form(values: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

describe('parseFeedback', () => {
  it('accepts a complete submission', () => {
    const r = parseFeedback(form({ rating: '4', body: ' Very good.\r\n\r\n\r\nThanks ', displayName: ' Asha  K. ', city: 'Jaipur', consent: 'on', ref: 'ab12cd34' }))
    expect(r).toEqual({
      ok: true,
      data: { rating: 4, body: 'Very good.\n\nThanks', displayName: 'Asha K.', city: 'Jaipur', publish: true, ref: 'AB12CD34' },
    })
  })

  it('defaults to private when the consent box is not ticked', () => {
    const r = parseFeedback(form({ rating: '5', displayName: 'Ravi' }))
    expect(r.ok && r.data.publish).toBe(false)
    expect(r.ok && r.data.ref).toBeNull()
  })

  it('requires a 1–5 rating and a display name', () => {
    for (const rating of ['', '0', '6', '4.5', 'five']) {
      const r = parseFeedback(form({ rating, displayName: 'Ravi' }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors.rating?.code).toBe('rating')
    }
    const r = parseFeedback(form({ rating: '3', displayName: ' A ' }))
    expect(!r.ok && r.errors.displayName?.code).toBe('displayName')
  })

  it('enforces length limits', () => {
    const r = parseFeedback(
      form({
        rating: '3',
        displayName: 'x'.repeat(FEEDBACK_LIMITS.displayName + 1),
        body: 'y'.repeat(FEEDBACK_LIMITS.body + 1),
        city: 'z'.repeat(FEEDBACK_LIMITS.city + 1),
      }),
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.displayName).toEqual({ code: 'tooLong', max: FEEDBACK_LIMITS.displayName })
      expect(r.errors.body).toEqual({ code: 'tooLong', max: FEEDBACK_LIMITS.body })
      expect(r.errors.city).toEqual({ code: 'tooLong', max: FEEDBACK_LIMITS.city })
    }
  })
})

describe('text helpers', () => {
  it('normalizes appointment references', () => {
    expect(normalizeRef(' ab12cd34 ')).toBe('AB12CD34')
    expect(normalizeRef('AB12-CD34')).toBeNull()
    expect(normalizeRef('ABC')).toBeNull()
    expect(normalizeRef("'; drop table")).toBeNull()
    expect(normalizeRef(undefined)).toBeNull()
  })

  it('strips control characters', () => {
    expect(oneLine('A\u0000sha\tK.\n')).toBe('A sha K.')
    expect(multiLine('Line 1  \n\u0007Line 2')).toBe('Line 1\n Line 2')
  })
})
