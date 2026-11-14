import { describe, expect, it } from 'vitest'
import { pdfMoney, pdfSafe, renderInvoicePdf, type PdfDocumentData } from '@/lib/invoices/pdf'

const invoice: PdfDocumentData = {
  kind: 'invoice',
  number: 'KDC/2026-27/0001',
  issuedAt: '2026-11-14T05:30:00Z',
  seller: { name: 'KeshDerma Clinic', legalName: 'KeshDerma Clinic', address: ['Clinic address'], stateCode: '08' },
  billTo: { name: 'प्रिया शर्मा', phone: '+919876543210' },
  placeOfSupply: '08',
  lines: [
    {
      description: 'Hair consultation',
      sac: '999312',
      qty: 1,
      unitPaise: 60000,
      taxablePaise: 60000,
      gstRate: 0,
      cgstRate: 0,
      sgstRate: 0,
      igstRate: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalPaise: 60000,
    },
  ],
  subtotalPaise: 60000,
  cgstPaise: 0,
  sgstPaise: 0,
  igstPaise: 0,
  totalPaise: 60000,
}

describe('invoice PDF fonts', () => {
  it('prints the rupee sign and keeps Devanagari text', () => {
    expect(pdfMoney(12345650)).toBe('₹1,23,456.50')
    expect(pdfSafe('प्रिया  शर्मा')).toBe('प्रिया शर्मा')
  })

  it('renders an invoice with the Noto fonts embedded', async () => {
    const pdf = await renderInvoicePdf(invoice)
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
    const raw = pdf.toString('latin1')
    expect(raw).toMatch(/NotoSans/)
    expect(raw).not.toMatch(/\/BaseFont\s*\/Helvetica\b/)
  }, 30_000)
})
