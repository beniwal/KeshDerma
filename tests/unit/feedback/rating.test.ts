import { describe, expect, it } from 'vitest'
import { aggregateRatings, formatRating, isRatingValue, ratingShare, roundRating } from '@/lib/reviews/rating'

describe('aggregateRatings', () => {
  it('averages valid 1–5 ratings and builds the distribution', () => {
    const agg = aggregateRatings([5, 5, 4, 3, 5])
    expect(agg).toEqual({ average: 4.4, count: 5, distribution: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 3 } })
  })

  it('ignores empty and invalid values', () => {
    const agg = aggregateRatings([5, null, undefined, 0, 6, 4.5, Number.NaN, 1])
    expect(agg.count).toBe(2)
    expect(agg.average).toBe(3)
  })

  it('returns a null average when there is nothing to aggregate', () => {
    expect(aggregateRatings([])).toEqual({ average: null, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } })
  })

  it('accepts any iterable', () => {
    expect(aggregateRatings(new Set([2, 4])).average).toBe(3)
  })
})

describe('rounding and formatting', () => {
  it('rounds half up to one decimal', () => {
    expect(roundRating(4.85)).toBe(4.9)
    expect(roundRating(4.84)).toBe(4.8)
    expect(roundRating(4.75)).toBe(4.8)
  })

  it('always shows one decimal', () => {
    expect(formatRating(5)).toBe('5.0')
    expect(formatRating(4.76)).toBe('4.8')
    expect(formatRating(4.76, 'hi-IN')).toBe('4.8')
  })

  it('computes distribution shares as whole percentages', () => {
    const agg = aggregateRatings([5, 5, 4])
    expect(ratingShare(agg, 5)).toBe(67)
    expect(ratingShare(agg, 1)).toBe(0)
    expect(ratingShare(aggregateRatings([]), 5)).toBe(0)
  })

  it('validates rating values', () => {
    expect([1, 2, 3, 4, 5].every(isRatingValue)).toBe(true)
    expect([0, 6, 2.5, '5', null].some(isRatingValue)).toBe(false)
  })
})
