import { describe, expect, it } from 'vitest'
import { computeGst, computeGstInclusive, isIntraState, placeOfSupplyLabel, rateToBp, roundDiv } from '@/lib/invoices/gst'

const RAJASTHAN = { sellerStateCode: '08' }
const line = (unitPaise: number, gstRate: number, qty = 1) => ({ description: 'Consultation', sac: '999312', unitPaise, gstRate, qty })

describe('roundDiv and rates', () => {
  it('rounds halves up with exact integer arithmetic', () => {
    expect(roundDiv(5, 2)).toBe(3)
    expect(roundDiv(4, 2)).toBe(2)
    expect(roundDiv(14, 10)).toBe(1)
    expect(roundDiv(15, 10)).toBe(2)
    expect(roundDiv(0, 7)).toBe(0)
  })
  it('rejects non-integers and negatives', () => {
    expect(() => roundDiv(1.5, 2)).toThrow(RangeError)
    expect(() => roundDiv(-1, 2)).toThrow(RangeError)
  })
  it('converts percent to basis points without float drift', () => {
    expect(rateToBp(18)).toBe(1800)
    expect(rateToBp(2.5)).toBe(250)
    expect(rateToBp(0.1)).toBe(10)
    expect(() => rateToBp(-1)).toThrow()
  })
})

describe('GST: same state (intra-state) → CGST + SGST', () => {
  it('splits 18% into equal 9% halves', () => {
    const t = computeGst([line(50000, 18)], RAJASTHAN)
    expect(t.intraState).toBe(true)
    expect(t.subtotalPaise).toBe(50000)
    expect(t.cgstPaise).toBe(4500)
    expect(t.sgstPaise).toBe(4500)
    expect(t.igstPaise).toBe(0)
    expect(t.totalPaise).toBe(59000)
    expect(t.lines[0]).toMatchObject({ cgstRate: 9, sgstRate: 9, igstRate: 0, gstRate: 18 })
  })

  it('rounds each half to the paisa (half up) and keeps them equal', () => {
    // 2.5% of ₹3.33 = 8.325 paise per head → 8 each.
    const odd = computeGst([line(333, 5)], RAJASTHAN)
    expect([odd.cgstPaise, odd.sgstPaise]).toEqual([8, 8])
    expect(odd.totalPaise).toBe(349)
    // 9% of ₹0.50 = 4.5 paise per head → 5 each (half up).
    const half = computeGst([line(50, 18)], RAJASTHAN)
    expect([half.cgstPaise, half.sgstPaise]).toEqual([5, 5])
  })

  it('handles quantity and several lines', () => {
    const t = computeGst([line(30000, 12, 2), line(20000, 0)], RAJASTHAN)
    expect(t.subtotalPaise).toBe(80000)
    expect(t.cgstPaise).toBe(3600)
    expect(t.sgstPaise).toBe(3600)
    expect(t.totalPaise).toBe(87200)
    expect(t.exempt).toBe(false)
  })
})

describe('GST: other state (inter-state) → IGST', () => {
  it('charges the full rate as IGST', () => {
    const t = computeGst([line(50000, 18)], { sellerStateCode: '08', placeOfSupplyStateCode: '27' })
    expect(isIntraState({ sellerStateCode: '08', placeOfSupplyStateCode: '27' })).toBe(false)
    expect(t.intraState).toBe(false)
    expect([t.cgstPaise, t.sgstPaise, t.igstPaise]).toEqual([0, 0, 9000])
    expect(t.totalPaise).toBe(59000)
    expect(t.lines[0]).toMatchObject({ igstRate: 18, cgstRate: 0 })
  })

  it('rounds IGST once on the whole rate', () => {
    // 5% of ₹3.33 = 16.65 → 17 (intra-state would be 8 + 8 = 16).
    expect(computeGst([line(333, 5)], { sellerStateCode: '08', placeOfSupplyStateCode: '07' }).igstPaise).toBe(17)
  })

  it('defaults the place of supply to the clinic state (in-clinic healthcare)', () => {
    expect(isIntraState({ sellerStateCode: '08' })).toBe(true)
    expect(placeOfSupplyLabel('Rajasthan', '08')).toBe('Rajasthan (08)')
  })
})

describe('GST exempt (rate 0, the default for consultations)', () => {
  it('charges no tax and flags the invoice as exempt', () => {
    const t = computeGst([line(50000, 0)], RAJASTHAN)
    expect(t.exempt).toBe(true)
    expect(t.taxPaise).toBe(0)
    expect(t.totalPaise).toBe(50000)
  })
})

describe('GST-inclusive amounts (payment links, desk payments, refunds)', () => {
  it('backs out the taxable value so the parts add up exactly', () => {
    const t = computeGstInclusive({ description: 'Link', sac: '999312', gstRate: 18, totalPaise: 59000 }, RAJASTHAN)
    expect(t.subtotalPaise).toBe(50000)
    expect([t.cgstPaise, t.sgstPaise]).toEqual([4500, 4500])
    expect(t.totalPaise).toBe(59000)
  })

  it('never loses or invents a paisa, for any amount and rate', () => {
    for (const rate of [0, 5, 12, 18, 28, 0.25]) {
      for (const total of [1, 99, 100, 333, 1001, 50000, 123457, 9999999]) {
        const intra = computeGstInclusive({ description: 'x', sac: 's', gstRate: rate, totalPaise: total }, RAJASTHAN)
        expect(intra.subtotalPaise + intra.cgstPaise + intra.sgstPaise).toBe(total)
        expect(intra.cgstPaise).toBe(intra.sgstPaise)
        const inter = computeGstInclusive({ description: 'x', sac: 's', gstRate: rate, totalPaise: total }, { sellerStateCode: '08', placeOfSupplyStateCode: '27' })
        expect(inter.subtotalPaise + inter.igstPaise).toBe(total)
      }
    }
  })

  it('is the identity for exempt services', () => {
    const t = computeGstInclusive({ description: 'x', sac: '999312', gstRate: 0, totalPaise: 75050 }, RAJASTHAN)
    expect(t.subtotalPaise).toBe(75050)
    expect(t.exempt).toBe(true)
  })
})
