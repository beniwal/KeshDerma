import 'server-only'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { formatDate } from '@/lib/format'
import { amountInWords } from './words'

/**
 * Branded A4 invoice / credit note (green and gold), rendered with @react-pdf/renderer.
 * Text is set in Noto Sans with Noto Sans Devanagari as a fallback (src/lib/invoices/fonts), so the
 * rupee sign and Hindi patient names print correctly. If the font files are missing, it falls back to
 * the built-in Helvetica and strips characters Helvetica cannot draw.
 */
export type PdfLine = {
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

export type PdfDocumentData = {
  kind: 'invoice' | 'credit_note'
  number: string
  issuedAt: string
  seller: {
    name: string
    legalName: string
    address: string[]
    phone?: string
    email?: string
    gstin?: string
    stateCode?: string
  }
  billTo: { name: string; phone?: string | null; email?: string | null }
  placeOfSupply: string | null
  lines: PdfLine[]
  subtotalPaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
  appointmentRef?: string | null
  appointmentAt?: string | null
  paymentMethod?: string | null
  paymentProvider?: string | null
  providerPaymentId?: string | null
  paidAt?: string | null
  originalInvoiceNumber?: string | null
  reason?: string | null
}

const C = {
  green950: '#062a12',
  green900: '#0b3d1b',
  green700: '#1e6232',
  green50: '#eff5ec',
  gold600: '#a87818',
  gold500: '#c09024',
  gold50: '#fbf5e6',
  ink: '#151815',
  muted: '#5b5f58',
  line: '#e6e0d2',
}

const FONT_DIR = path.join(process.cwd(), 'src/lib/invoices/fonts')
const unicodeFonts = (() => {
  const file = (name: string) => path.join(FONT_DIR, `${name}.ttf`)
  const families = ['NotoSans', 'NotoSansDevanagari']
  if (!families.every((f) => existsSync(file(`${f}-Regular`)) && existsSync(file(`${f}-Bold`)))) {
    console.warn(`[invoices] Unicode fonts missing in ${FONT_DIR}, using Helvetica`)
    return false
  }
  for (const family of families) {
    Font.register({
      family,
      fonts: [
        { src: file(`${family}-Regular`), fontWeight: 400 },
        { src: file(`${family}-Bold`), fontWeight: 700 },
      ],
    })
  }
  // Hindi words should break between words, not mid-syllable.
  Font.registerHyphenationCallback((word) => [word])
  return true
})()
const SANS = unicodeFonts ? ['NotoSans', 'NotoSansDevanagari'] : 'Helvetica'
const BOLD = unicodeFonts ? { fontFamily: SANS, fontWeight: 700 as const } : { fontFamily: 'Helvetica-Bold' }

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 56, paddingHorizontal: 40, fontFamily: SANS, fontSize: 9, color: C.ink, lineHeight: 1.35 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  emblem: { width: 34, height: 34, marginRight: 8 },
  wordKesh: { fontFamily: 'Times-Roman', fontSize: 20, color: C.green900 },
  wordDerma: { fontFamily: 'Times-Roman', fontSize: 20, color: C.gold600 },
  wordClinic: { fontSize: 8, color: C.muted, letterSpacing: 1.5, marginLeft: 6, marginTop: 6 },
  small: { fontSize: 8.5, color: C.muted },
  titleBox: { alignItems: 'flex-end' },
  title: { ...BOLD, fontSize: 15, color: C.green900, letterSpacing: 1 },
  number: { ...BOLD, fontSize: 10, marginTop: 4 },
  rule: { height: 1.2, backgroundColor: C.gold500, marginTop: 14, marginBottom: 14 },
  cols: { flexDirection: 'row', gap: 16 },
  col: { flex: 1, borderWidth: 0.75, borderColor: C.line, borderRadius: 6, padding: 10 },
  label: { fontSize: 7.5, color: C.gold600, letterSpacing: 1.2, marginBottom: 4, ...BOLD },
  strong: BOLD,
  kv: { flexDirection: 'row', marginBottom: 2 },
  k: { width: 92, color: C.muted },
  v: { flex: 1 },
  table: { marginTop: 16, borderWidth: 0.75, borderColor: C.line, borderRadius: 6 },
  th: { flexDirection: 'row', backgroundColor: C.green50, paddingVertical: 6, paddingHorizontal: 6, ...BOLD, fontSize: 8, color: C.green900 },
  tr: { flexDirection: 'row', paddingVertical: 7, paddingHorizontal: 6, borderTopWidth: 0.75, borderColor: C.line },
  cIdx: { width: 16 },
  cDesc: { flex: 1, paddingRight: 6 },
  cSac: { width: 46 },
  cQty: { width: 24, textAlign: 'right' },
  cAmt: { width: 64, textAlign: 'right' },
  cGst: { width: 70, textAlign: 'right' },
  totalsWrap: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12 },
  totals: { width: 230 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.5 },
  grand: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: C.green900, color: '#ffffff', borderRadius: 4, ...BOLD, fontSize: 10.5 },
  words: { marginTop: 10, padding: 8, backgroundColor: C.gold50, borderRadius: 4 },
  notes: { marginTop: 16, fontSize: 8, color: C.muted },
  footer: { position: 'absolute', left: 40, right: 40, bottom: 26, borderTopWidth: 0.75, borderColor: C.line, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: C.muted },
})

// Helvetica (WinAnsi) cannot draw characters outside Latin-1 plus a few typographic marks; only
// used when the Unicode fonts failed to load.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'.split(''))
export function pdfSafe(text: string | null | undefined): string {
  if (!text) return ''
  const clean = text.replace(/[\u0000-\u001f]/g, ' ')
  const out = unicodeFonts
    ? clean
    : clean
        .replace(/₹/g, 'Rs.')
        .replace(/[‐-‒]/g, '-')
        .split('')
        .filter((ch) => ch.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.has(ch))
        .join('')
  return out.replace(/\s{2,}/g, ' ').trim()
}

/** Paise as "₹1,23,456.50" (Indian digit grouping, always two decimals). */
export function pdfMoney(paise: number): string {
  const sign = paise < 0 ? '-' : ''
  const v = Math.abs(paise) / 100
  return `${sign}${unicodeFonts ? '₹' : 'Rs. '}${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`
}

function pct(rate: number): string {
  return `${Number.isInteger(rate) ? rate : rate.toFixed(2).replace(/0$/, '')}%`
}

const METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Netbanking',
  wallet: 'Wallet',
  emi: 'EMI',
  paylater: 'Pay later',
  cash: 'Cash',
}

let emblemCache: Buffer | null | undefined
function emblem(): Buffer | null {
  if (emblemCache !== undefined) return emblemCache
  try {
    emblemCache = readFileSync(path.join(process.cwd(), 'public/brand/emblem-128.png'))
  } catch {
    emblemCache = null
  }
  return emblemCache
}

function KV({ k, v }: { k: string; v: string | null | undefined }) {
  if (!v) return null
  return (
    <View style={s.kv}>
      <Text style={s.k}>{k}</Text>
      <Text style={s.v}>{pdfSafe(v)}</Text>
    </View>
  )
}

function InvoiceDocument({ d }: { d: PdfDocumentData }) {
  const isCredit = d.kind === 'credit_note'
  const tax = d.cgstPaise + d.sgstPaise + d.igstPaise
  const title = isCredit ? 'CREDIT NOTE' : tax > 0 ? 'TAX INVOICE' : 'INVOICE'
  const logo = emblem()
  const firstRate = d.lines[0]
  const method = d.paymentMethod ? (METHOD_LABELS[d.paymentMethod] ?? d.paymentMethod) : null
  const providerLabel =
    d.paymentProvider === 'razorpay' ? 'Razorpay' : d.paymentProvider === 'cash' ? 'Paid at the clinic' : d.paymentProvider === 'manual' ? 'Paid at the clinic' : null
  return (
    <Document title={`${title} ${d.number}`} author={pdfSafe(d.seller.legalName)} creator="KeshDerma Clinic" producer="KeshDerma Clinic">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={{ maxWidth: 300 }}>
            <View style={s.brandRow}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt attribute */}
              {logo && <Image style={s.emblem} src={{ data: logo, format: 'png' }} />}
              <Text style={s.wordKesh}>Kesh</Text>
              <Text style={s.wordDerma}>Derma</Text>
              <Text style={s.wordClinic}>CLINIC</Text>
            </View>
            <Text style={s.strong}>{pdfSafe(d.seller.legalName)}</Text>
            {d.seller.address.map((l, i) => (
              <Text key={i} style={s.small}>
                {pdfSafe(l)}
              </Text>
            ))}
            {(d.seller.phone || d.seller.email) && (
              <Text style={s.small}>{pdfSafe([d.seller.phone, d.seller.email].filter(Boolean).join('  ·  '))}</Text>
            )}
            {d.seller.gstin ? <Text style={[s.small, s.strong]}>GSTIN: {d.seller.gstin}</Text> : null}
          </View>
          <View style={s.titleBox}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.number}>{d.number}</Text>
            <Text style={s.small}>Date: {formatDate(d.issuedAt, 'date', 'en')}</Text>
            {isCredit && d.originalInvoiceNumber ? <Text style={s.small}>Against invoice {d.originalInvoiceNumber}</Text> : null}
          </View>
        </View>

        <View style={s.rule} />

        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.label}>BILL TO</Text>
            <Text style={s.strong}>{pdfSafe(d.billTo.name) || '-'}</Text>
            {d.billTo.phone ? <Text>{d.billTo.phone}</Text> : null}
            {d.billTo.email ? <Text>{pdfSafe(d.billTo.email)}</Text> : null}
          </View>
          <View style={s.col}>
            <Text style={s.label}>DETAILS</Text>
            <KV k="Place of supply" v={d.placeOfSupply} />
            <KV k="Booking ref" v={d.appointmentRef} />
            <KV k="Appointment" v={d.appointmentAt ? formatDate(d.appointmentAt, 'dateTime', 'en') : null} />
            {isCredit ? (
              <KV k="Reason" v={d.reason} />
            ) : (
              <>
                <KV k="Paid by" v={[method, providerLabel].filter(Boolean).join(' via ') || null} />
                <KV k="Paid on" v={d.paidAt ? formatDate(d.paidAt, 'dateTime', 'en') : null} />
              </>
            )}
            <KV k={d.paymentProvider === 'razorpay' ? 'Razorpay payment' : 'Payment ref'} v={d.providerPaymentId} />
          </View>
        </View>

        <View style={s.table}>
          <View style={s.th}>
            <Text style={s.cIdx}>#</Text>
            <Text style={s.cDesc}>Description</Text>
            <Text style={s.cSac}>SAC</Text>
            <Text style={s.cQty}>Qty</Text>
            <Text style={s.cAmt}>Rate</Text>
            <Text style={s.cAmt}>Taxable value</Text>
            <Text style={s.cGst}>GST</Text>
            <Text style={s.cAmt}>Total</Text>
          </View>
          {d.lines.map((l, i) => {
            const lineTax = l.cgstPaise + l.sgstPaise + l.igstPaise
            return (
              <View key={i} style={s.tr} wrap={false}>
                <Text style={s.cIdx}>{i + 1}</Text>
                <Text style={s.cDesc}>{pdfSafe(l.description)}</Text>
                <Text style={s.cSac}>{l.sac}</Text>
                <Text style={s.cQty}>{l.qty}</Text>
                <Text style={s.cAmt}>{pdfMoney(l.unitPaise)}</Text>
                <Text style={s.cAmt}>{pdfMoney(l.taxablePaise)}</Text>
                <Text style={s.cGst}>{l.gstRate === 0 ? '0% (exempt)' : `${pct(l.gstRate)}  ${pdfMoney(lineTax)}`}</Text>
                <Text style={s.cAmt}>{pdfMoney(l.totalPaise)}</Text>
              </View>
            )
          })}
        </View>

        <View style={s.totalsWrap}>
          <View style={s.totals}>
            <View style={s.totalRow}>
              <Text>Taxable value</Text>
              <Text>{pdfMoney(d.subtotalPaise)}</Text>
            </View>
            {d.igstPaise > 0 ? (
              <View style={s.totalRow}>
                <Text>IGST @ {pct(firstRate?.igstRate ?? 0)}</Text>
                <Text>{pdfMoney(d.igstPaise)}</Text>
              </View>
            ) : (
              <>
                <View style={s.totalRow}>
                  <Text>CGST @ {pct(firstRate?.cgstRate ?? 0)}</Text>
                  <Text>{pdfMoney(d.cgstPaise)}</Text>
                </View>
                <View style={s.totalRow}>
                  <Text>SGST @ {pct(firstRate?.sgstRate ?? 0)}</Text>
                  <Text>{pdfMoney(d.sgstPaise)}</Text>
                </View>
              </>
            )}
            <View style={s.grand}>
              <Text>{isCredit ? 'Total credited' : 'Total'}</Text>
              <Text>{pdfMoney(d.totalPaise)}</Text>
            </View>
          </View>
        </View>

        <View style={s.words}>
          <Text>
            <Text style={s.strong}>Amount in words: </Text>
            {amountInWords(d.totalPaise)}
          </Text>
        </View>

        <View style={s.notes}>
          {tax === 0 && <Text>GST exempt healthcare service.</Text>}
          {isCredit && <Text>This credit note records a refund to the original payment method.</Text>}
          <Text>This is a computer-generated document and does not need a signature.</Text>
        </View>

        <View style={s.footer} fixed>
          <Text>Thank you for choosing {pdfSafe(d.seller.name)}.</Text>
          <Text render={({ pageNumber, totalPages }) => `${d.number}  ·  Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export async function renderInvoicePdf(d: PdfDocumentData): Promise<Buffer> {
  return renderToBuffer(<InvoiceDocument d={d} />)
}
