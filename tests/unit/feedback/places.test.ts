import { describe, expect, it } from 'vitest'
import { PLACES_FIELD_MASK, mapPlacesResponse, parseStoredReviews, placeDetailsUrl, placesErrorMessage } from '@/lib/reviews/places'

/** Shape of a Places API (New) place details response, trimmed to the requested field mask. */
const response = {
  rating: 4.76,
  userRatingCount: 212,
  googleMapsUri: 'https://maps.google.com/?cid=123',
  reviews: [
    {
      name: 'places/abc/reviews/1',
      relativePublishTimeDescription: '2 weeks ago',
      rating: 5,
      text: { text: 'Translated text', languageCode: 'en' },
      originalText: { text: 'डॉक्टर बहुत अच्छे हैं', languageCode: 'hi' },
      authorAttribution: {
        displayName: 'Asha K',
        uri: 'https://www.google.com/maps/contrib/1',
        photoUri: '//lh3.googleusercontent.com/a/photo=s128',
      },
      publishTime: '2026-10-27T10:00:00Z',
      googleMapsUri: 'https://www.google.com/maps/reviews/data=1',
    },
    {
      rating: 4,
      text: { text: '  Clean clinic.  ', languageCode: 'en' },
      authorAttribution: { displayName: 'Ravi', uri: 'http://insecure.example/profile' },
    },
    { rating: 0, text: { text: 'Invalid rating' } },
    { rating: 7, text: { text: 'Out of range' } },
    'not an object',
    { rating: 3 },
  ],
}

describe('placeDetailsUrl and field mask', () => {
  it('requests exactly the fields the site shows', () => {
    expect(PLACES_FIELD_MASK).toBe('rating,userRatingCount,reviews,googleMapsUri')
    expect(placeDetailsUrl('ChIJ abc/def')).toBe('https://places.googleapis.com/v1/places/ChIJ%20abc%2Fdef?languageCode=en')
  })
})

describe('mapPlacesResponse', () => {
  const mapped = mapPlacesResponse(response)

  it('maps the aggregate rating, count and place link', () => {
    expect(mapped.rating).toBe(4.8)
    expect(mapped.total).toBe(212)
    expect(mapped.placeUrl).toBe('https://maps.google.com/?cid=123')
  })

  it('keeps the reviewer’s original words, name, photo and links unedited', () => {
    expect(mapped.reviews[0]).toEqual({
      author: 'Asha K',
      authorUri: 'https://www.google.com/maps/contrib/1',
      photoUri: 'https://lh3.googleusercontent.com/a/photo=s128',
      rating: 5,
      text: 'डॉक्टर बहुत अच्छे हैं',
      language: 'hi',
      relativeTime: '2 weeks ago',
      publishTime: '2026-10-27T10:00:00Z',
      uri: 'https://www.google.com/maps/reviews/data=1',
    })
  })

  it('falls back to the text field, trims it, and drops non-https links', () => {
    expect(mapped.reviews[1]).toMatchObject({ author: 'Ravi', text: 'Clean clinic.', authorUri: null, photoUri: null, uri: null })
  })

  it('skips reviews with invalid ratings and keeps rating-only reviews', () => {
    expect(mapped.reviews.map((r) => r.rating)).toEqual([5, 4, 3])
    expect(mapped.reviews[2]).toMatchObject({ author: 'Google user', text: '' })
  })

  it('returns an empty result for missing or malformed payloads', () => {
    expect(mapPlacesResponse(null)).toEqual({ rating: null, total: null, reviews: [], placeUrl: null })
    expect(mapPlacesResponse({ rating: 'high' })).toEqual({ rating: null, total: null, reviews: [], placeUrl: null })
    expect(mapPlacesResponse({})).toEqual({ rating: null, total: null, reviews: [], placeUrl: null })
  })

  it('clamps the rating to 0–5', () => {
    expect(mapPlacesResponse({ rating: 9 }).rating).toBe(5)
    expect(mapPlacesResponse({ rating: -1 }).rating).toBe(0)
  })
})

describe('parseStoredReviews', () => {
  it('round-trips mapped reviews and drops malformed entries', () => {
    const stored = JSON.parse(JSON.stringify(mapPlacesResponse(response).reviews))
    expect(parseStoredReviews(stored)).toEqual(mapPlacesResponse(response).reviews)
    expect(parseStoredReviews([{ author: 'x', rating: 9 }, { rating: 5 }, null])).toEqual([])
    expect(parseStoredReviews('nope')).toEqual([])
  })

  it('accepts older rows without language or uri', () => {
    const [r] = parseStoredReviews([{ author: 'A', authorUri: null, photoUri: null, rating: 4, text: 'Ok', relativeTime: '', publishTime: null }])
    expect(r).toMatchObject({ author: 'A', language: null, uri: null })
  })
})

describe('placesErrorMessage', () => {
  it('includes Google’s status and message', () => {
    expect(placesErrorMessage(403, { error: { code: 403, status: 'PERMISSION_DENIED', message: 'API key not valid.' } })).toBe(
      'Places API HTTP 403 – PERMISSION_DENIED: API key not valid.',
    )
    expect(placesErrorMessage(500, null)).toBe('Places API HTTP 500')
  })
})
