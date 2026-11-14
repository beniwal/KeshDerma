/**
 * Amounts in words in the Indian numbering system (thousand, lakh, crore), as printed on invoices:
 * 12345678 paise -> "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Seventy Eight Paise Only".
 */
const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function belowHundred(n: number): string {
  if (n < 20) return ONES[n]
  const t = TENS[Math.floor(n / 10)]
  return n % 10 ? `${t} ${ONES[n % 10]}` : t
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100)
  const rest = n % 100
  const parts: string[] = []
  if (h) parts.push(`${ONES[h]} Hundred`)
  if (rest) parts.push(belowHundred(rest))
  return parts.join(' ')
}

/** Whole number in Indian-system words. 0 -> "Zero". Crores repeat for very large values. */
export function indianNumberWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`Expected a non-negative integer, got ${n}`)
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  let rest = n % 10_000_000
  if (crore) parts.push(`${indianNumberWords(crore)} Crore`)
  const lakh = Math.floor(rest / 100_000)
  rest %= 100_000
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`)
  const thousand = Math.floor(rest / 1000)
  rest %= 1000
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`)
  if (rest) parts.push(belowThousand(rest))
  return parts.join(' ')
}

/** Paise to invoice wording: "Rupees Five Hundred Only", "Rupees Ten and Fifty Paise Only". */
export function amountInWords(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new RangeError(`Expected non-negative integer paise, got ${paise}`)
  const rupees = Math.floor(paise / 100)
  const p = paise % 100
  if (rupees === 0 && p > 0) return `${belowHundred(p)} Paise Only`
  return `Rupees ${indianNumberWords(rupees)}${p ? ` and ${belowHundred(p)} Paise` : ''} Only`
}
