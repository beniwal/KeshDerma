/**
 * GST maths for clinic invoices. Pure functions: integer paise in, integer paise out.
 *
 * - Consultation fees are a GST-exclusive taxable value; the rate comes from services.gst_rate
 *   (0 = exempt healthcare service, the default).
 * - Place of supply for in-clinic healthcare is the clinic's state, so supplies are normally
 *   intra-state: CGST + SGST, each at half the rate. Inter-state supplies use IGST.
 * - Each tax head is rounded to the nearest paisa (half up). CGST and SGST are always equal.
 *
 * Rates are handled in basis points (18% = 1800) so no floating point reaches the tax amounts.
 */

export type GstLineInput = {
  description: string
  sac: string
  qty?: number
  /** Taxable value per unit, in paise, before GST. */
  unitPaise: number
  /** GST rate in percent, e.g. 18 or 0. */
  gstRate: number
}

export type GstLine = {
  description: string
  sac: string
  qty: number
  unitPaise: number
  taxablePaise: number
  gstRate: number
  cgstRate: number
  sgstRate: number
  igstRate: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
}

export type GstTotals = {
  lines: GstLine[]
  subtotalPaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  taxPaise: number
  totalPaise: number
  intraState: boolean
  /** True when no GST is charged on any line. */
  exempt: boolean
}

export type SupplyParties = {
  /** Two-digit GST state code of the clinic, e.g. "08" (Rajasthan). */
  sellerStateCode: string
  /** Two-digit GST state code of the place of supply. Defaults to the seller's state. */
  placeOfSupplyStateCode?: string
}

/** Round n / d to the nearest integer, halves up. Both must be non-negative integers. */
export function roundDiv(n: number, d: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(d) || n < 0 || d <= 0) {
    throw new RangeError(`roundDiv expects non-negative integers, got ${n} / ${d}`)
  }
  return Math.floor((2 * n + d) / (2 * d))
}

/** Percent (up to two decimals) to basis points: 18 -> 1800, 2.5 -> 250. */
export function rateToBp(rate: number): number {
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError(`Invalid GST rate ${rate}`)
  return Math.round(rate * 100)
}

export function isIntraState(parties: SupplyParties): boolean {
  const pos = parties.placeOfSupplyStateCode ?? parties.sellerStateCode
  return pos === parties.sellerStateCode
}

function taxOn(taxablePaise: number, bp: number, intra: boolean) {
  if (bp === 0) return { cgst: 0, sgst: 0, igst: 0 }
  if (intra) {
    const half = roundDiv(taxablePaise * bp, 20000)
    return { cgst: half, sgst: half, igst: 0 }
  }
  return { cgst: 0, sgst: 0, igst: roundDiv(taxablePaise * bp, 10000) }
}

function buildLine(input: GstLineInput, taxablePaise: number, tax: { cgst: number; sgst: number; igst: number }, intra: boolean): GstLine {
  const bp = rateToBp(input.gstRate)
  return {
    description: input.description,
    sac: input.sac,
    qty: input.qty ?? 1,
    unitPaise: input.unitPaise,
    taxablePaise,
    gstRate: bp / 100,
    cgstRate: intra ? bp / 200 : 0,
    sgstRate: intra ? bp / 200 : 0,
    igstRate: intra ? 0 : bp / 100,
    cgstPaise: tax.cgst,
    sgstPaise: tax.sgst,
    igstPaise: tax.igst,
    totalPaise: taxablePaise + tax.cgst + tax.sgst + tax.igst,
  }
}

function totalsOf(lines: GstLine[], intra: boolean): GstTotals {
  const sum = (k: keyof Pick<GstLine, 'taxablePaise' | 'cgstPaise' | 'sgstPaise' | 'igstPaise' | 'totalPaise'>) =>
    lines.reduce((acc, l) => acc + l[k], 0)
  const cgst = sum('cgstPaise')
  const sgst = sum('sgstPaise')
  const igst = sum('igstPaise')
  return {
    lines,
    subtotalPaise: sum('taxablePaise'),
    cgstPaise: cgst,
    sgstPaise: sgst,
    igstPaise: igst,
    taxPaise: cgst + sgst + igst,
    totalPaise: sum('totalPaise'),
    intraState: intra,
    exempt: cgst + sgst + igst === 0,
  }
}

function assertPaise(v: number, label: string) {
  if (!Number.isInteger(v) || v < 0) throw new RangeError(`${label} must be a non-negative integer number of paise`)
}

/** GST on taxable (GST-exclusive) line items. */
export function computeGst(items: GstLineInput[], parties: SupplyParties): GstTotals {
  const intra = isIntraState(parties)
  const lines = items.map((item) => {
    assertPaise(item.unitPaise, 'unitPaise')
    const qty = item.qty ?? 1
    if (!Number.isInteger(qty) || qty < 1) throw new RangeError('qty must be a positive integer')
    const taxable = item.unitPaise * qty
    return buildLine({ ...item, qty }, taxable, taxOn(taxable, rateToBp(item.gstRate), intra), intra)
  })
  return totalsOf(lines, intra)
}

/**
 * Split a GST-inclusive amount (what the patient actually paid, e.g. a payment link or a refund)
 * into taxable value and tax. The taxable value absorbs the rounding so that
 * taxable + CGST + SGST (+ IGST) equals the amount exactly and CGST stays equal to SGST.
 */
export function computeGstInclusive(
  item: Omit<GstLineInput, 'unitPaise' | 'qty'> & { totalPaise: number },
  parties: SupplyParties,
): GstTotals {
  assertPaise(item.totalPaise, 'totalPaise')
  const intra = isIntraState(parties)
  const bp = rateToBp(item.gstRate)
  const approxTaxable = roundDiv(item.totalPaise * 10000, 10000 + bp)
  const tax = taxOn(approxTaxable, bp, intra)
  const taxable = item.totalPaise - tax.cgst - tax.sgst - tax.igst
  const line = buildLine({ ...item, qty: 1, unitPaise: taxable }, taxable, tax, intra)
  return totalsOf([line], intra)
}

/** "Rajasthan (08)". */
export function placeOfSupplyLabel(state: string, stateCode: string): string {
  return `${state} (${stateCode})`
}
