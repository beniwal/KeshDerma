import { describe, expect, it } from 'vitest'
import { interleaveSlides } from '@/components/feedback/labels'
import type { Slide } from '@/components/feedback/types'

const t = (id: string): Slide => ({ kind: 'testimonial', id, name: id, city: null, rating: 5, body: id, lang: 'en', youtubeId: null, brand: 'both', isSample: false })
const g = (id: string): Slide => ({ kind: 'google', id, name: id, authorUri: null, photoUri: null, rating: 5, body: id, lang: 'en', relativeTime: '', uri: null })
const ids = (s: Slide[]) => s.map((x) => x.id)

describe('interleaveSlides', () => {
  it('keeps featured testimonials first, then alternates Google reviews and testimonials', () => {
    expect(ids(interleaveSlides([t('f1')], [t('t1'), t('t2'), t('t3')], [g('g1'), g('g2')]))).toEqual(['f1', 'g1', 't1', 'g2', 't2', 't3'])
  })

  it('works with only one source', () => {
    expect(ids(interleaveSlides([], [t('t1'), t('t2')], []))).toEqual(['t1', 't2'])
    expect(ids(interleaveSlides([], [], [g('g1'), g('g2')]))).toEqual(['g1', 'g2'])
    expect(interleaveSlides([], [], [])).toEqual([])
  })
})
