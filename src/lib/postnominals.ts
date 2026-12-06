const DIPLOMA = /^(p\.?\s*g\.?\s*d|diploma)/i

/**
 * Short degree line shown under the doctor's name, e.g. "B.A.M.S., M.D., Ph.D., P.G.D.Y.N.".
 * Drops the subject in brackets ("M.D. (Roga Nidana)" → "M.D.") and lists degrees before
 * diplomas, as post-nominals are usually written.
 */
export function postnominals(qualifications: readonly string[]): string {
  const short = [...new Set(qualifications.map((q) => q.replace(/\s*\(.*?\)\s*/g, ' ').trim()).filter(Boolean))]
  return [...short.filter((q) => !DIPLOMA.test(q)), ...short.filter((q) => DIPLOMA.test(q))].join(', ')
}
