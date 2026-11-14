import { describe, expect, it } from 'vitest'
import { cleanSourcePage, oneLine, parseEnquiry } from '@/components/forms/enquiry-schema'

const valid = {
  name: '  Asha Verma ',
  phone: '098765 43210',
  concern: 'hair',
  preferredTime: 'evening',
  message: '  Hair fall for three months  ',
  consent: 'on',
}

describe('parseEnquiry', () => {
  it('accepts a complete form and normalises values', () => {
    const r = parseEnquiry(valid)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toEqual({
      name: 'Asha Verma',
      phone: '+919876543210',
      concern: 'hair',
      preferredTime: 'evening',
      message: 'Hair fall for three months',
      consent: true,
    })
  })

  it('reads FormData the same way as a plain object', () => {
    const fd = new FormData()
    for (const [k, v] of Object.entries(valid)) fd.set(k, v)
    const r = parseEnquiry(fd)
    expect(r.ok && r.data.phone).toBe('+919876543210')
  })

  it('defaults the preferred time and turns an empty message into null', () => {
    const r = parseEnquiry({ ...valid, preferredTime: '', message: '   ' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.preferredTime).toBe('anytime')
    expect(r.data.message).toBeNull()
  })

  it('returns one error code per field', () => {
    const r = parseEnquiry({ name: 'A', phone: '12345', concern: 'teeth', consent: '' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual({
      name: 'required',
      phone: 'invalidPhone',
      concern: 'required',
      consent: 'consentRequired',
    })
  })

  it('flags a missing phone as required rather than invalid', () => {
    const r = parseEnquiry({ ...valid, phone: '   ' })
    expect(!r.ok && r.errors.phone).toBe('required')
  })

  it('rejects over-long names and messages', () => {
    const r = parseEnquiry({ ...valid, name: 'x'.repeat(81), message: 'y'.repeat(1001) })
    expect(!r.ok && r.errors).toEqual({ name: 'tooLong', message: 'tooLong' })
  })

  it('requires an explicit consent tick', () => {
    expect(parseEnquiry({ ...valid, consent: undefined }).ok).toBe(false)
    expect(parseEnquiry({ ...valid, consent: true }).ok).toBe(true)
  })
})

describe('cleanSourcePage', () => {
  it('keeps same-site paths', () => {
    expect(cleanSourcePage('/contact')).toBe('/contact')
    expect(cleanSourcePage('/conditions/hair-fall')).toBe('/conditions/hair-fall')
  })

  it('drops external, protocol-relative, odd or missing values', () => {
    expect(cleanSourcePage('https://evil.example')).toBeNull()
    expect(cleanSourcePage('//evil.example')).toBeNull()
    expect(cleanSourcePage('/a<script>')).toBeNull()
    expect(cleanSourcePage('/' + 'a'.repeat(250))).toBeNull()
    expect(cleanSourcePage(null)).toBeNull()
  })
})

describe('oneLine', () => {
  it('flattens whitespace for WhatsApp template parameters', () => {
    expect(oneLine('Hello\n\nthere\t  friend')).toBe('Hello there friend')
  })

  it('truncates with an ellipsis', () => {
    const out = oneLine('a'.repeat(20), 10)
    expect(out).toHaveLength(10)
    expect(out.endsWith('…')).toBe(true)
  })
})
