/**
 * "{city}" in page titles and descriptions (src/lib/seo/metadata.ts). A clinic with premises names
 * its city; an online-only practice says "online" for consultations and names New Delhi, where the
 * partner centre is, for therapies.
 */
import { describe, expect, it } from 'vitest'
import { placeOf, withCity } from '@/lib/seo/metadata'

const premises = { onlineOnly: false, address: { city: 'Jaipur' } }
const online = { onlineOnly: true, address: { city: 'Jaipur' } }

describe('placeOf', () => {
  it('names the clinic city when there are premises', () => {
    expect(placeOf(premises)).toBe('Jaipur')
    expect(placeOf(premises, 'therapy')).toBe('Jaipur')
  })

  it('has no place for online consultations, and New Delhi for therapies', () => {
    expect(placeOf(online)).toBeNull()
    expect(placeOf(online, 'therapy', 'en')).toBe('New Delhi')
    expect(placeOf(online, 'therapy', 'hi')).toBe('नई दिल्ली')
  })
})

describe('withCity', () => {
  it('substitutes a city', () => {
    expect(withCity('Acne treatment in {city}', 'Jaipur')).toBe('Acne treatment in Jaipur')
    expect(withCity('No placeholder here', null)).toBe('No placeholder here')
  })

  it('reads naturally online, in English', () => {
    expect(withCity('Acne treatment in {city}', null)).toBe('Acne treatment online')
    expect(withCity('Acne Treatment in {city} – Ayurvedic Care', null)).toBe('Acne Treatment Online – Ayurvedic Care')
    expect(withCity('Hair care online in {city}', null)).toBe('Hair care online')
    expect(withCity('Articles on {category} from KeshDerma Clinic, {city}.', null)).toBe('Articles on {category} from KeshDerma Clinic.')
  })

  it('reads naturally online, in Hindi', () => {
    expect(withCity('{city} में मुँहासों का उपचार', null)).toBe('ऑनलाइन मुँहासों का उपचार')
    expect(withCity('केशडर्मा क्लिनिक, {city} से लेख।', null)).toBe('केशडर्मा क्लिनिक से लेख।')
    expect(withCity('{city} स्थित केशडर्मा क्लिनिक', null)).toBe('केशडर्मा क्लिनिक')
  })
})
