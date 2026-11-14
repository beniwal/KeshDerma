import { describe, expect, it } from 'vitest'
import { cancellationRefundPaise, isPast, paiseToDecimal, refundTargetPaise, rupeesToPaise } from '@/lib/payments/math'
import { aggregateDaily, methodBucket, toCsv } from '@/lib/payments/reports'
import { mockId, paymentLinkButtonSuffix } from '@/lib/razorpay/client'

describe('refund amount maths', () => {
  it('refunds floor(paid × percent / 100) minus what was already refunded', () => {
    expect(cancellationRefundPaise(50000, 100, 0)).toBe(50000)
    expect(cancellationRefundPaise(50000, 50, 0)).toBe(25000)
    expect(cancellationRefundPaise(50001, 50, 0)).toBe(25000)
    expect(cancellationRefundPaise(99999, 33, 0)).toBe(32999)
    expect(cancellationRefundPaise(50000, 100, 25000)).toBe(25000)
  })

  it('never goes negative and clamps the percentage', () => {
    expect(cancellationRefundPaise(50000, 50, 30000)).toBe(0)
    expect(cancellationRefundPaise(50000, 150, 0)).toBe(50000)
    expect(cancellationRefundPaise(50000, -10, 0)).toBe(0)
    expect(cancellationRefundPaise(50000, 0, 0)).toBe(0)
  })

  it('computes the target total used by the database reservation', () => {
    expect(refundTargetPaise(59000, 50)).toBe(29500)
    expect(refundTargetPaise(333, 50)).toBe(166)
  })
})

describe('rupee input parsing', () => {
  it('parses amounts staff type', () => {
    expect(rupeesToPaise('500')).toBe(50000)
    expect(rupeesToPaise('750.5')).toBe(75050)
    expect(rupeesToPaise('1,250.75')).toBe(125075)
    expect(rupeesToPaise('₹ 99')).toBe(9900)
  })
  it('rejects anything ambiguous', () => {
    for (const bad of ['', 'abc', '1.234', '-5', '12e3', '10000000']) expect(rupeesToPaise(bad)).toBeNull()
  })
  it('formats paise for CSV', () => {
    expect(paiseToDecimal(50050)).toBe('500.50')
    expect(paiseToDecimal(5)).toBe('0.05')
    expect(paiseToDecimal(-2500)).toBe('-25.00')
  })
  it('tells whether an instant is past', () => {
    const now = Date.parse('2026-11-10T10:00:00Z')
    expect(isPast('2026-11-10T09:59:59Z', now)).toBe(true)
    expect(isPast('2026-11-10T10:00:01Z', now)).toBe(false)
    expect(isPast(null, now)).toBe(false)
  })
})

describe('daily totals by IST day', () => {
  it('groups payments and refunds by India date, with method buckets and net', () => {
    const days = aggregateDaily(
      '2026-11-09',
      '2026-11-10',
      [
        { paid_at: '2026-11-09T18:29:00Z', amount_paise: 50000, method: 'upi' }, // 9 Nov 23:59 IST
        { paid_at: '2026-11-09T18:31:00Z', amount_paise: 30000, method: 'card' }, // 10 Nov 00:01 IST
        { paid_at: '2026-11-10T08:00:00Z', amount_paise: 20000, method: 'cash' },
        { paid_at: '2026-11-10T09:00:00Z', amount_paise: 10000, method: 'emi' },
        { paid_at: null, amount_paise: 99999, method: 'upi' },
        { paid_at: '2026-11-12T08:00:00Z', amount_paise: 99999, method: 'upi' }, // out of range
      ],
      [{ created_at: '2026-11-10T07:00:00Z', amount_paise: 15000 }],
    )
    expect(days.map((d) => d.date)).toEqual(['2026-11-10', '2026-11-09'])
    const [nov10, nov9] = days
    expect(nov9).toMatchObject({ count: 1, grossPaise: 50000, refundsPaise: 0, netPaise: 50000 })
    expect(nov9.byMethod.upi).toBe(50000)
    expect(nov10).toMatchObject({ count: 3, grossPaise: 60000, refundsPaise: 15000, netPaise: 45000 })
    expect(nov10.byMethod).toMatchObject({ card: 30000, cash: 20000, other: 10000, upi: 0 })
    expect(methodBucket(null)).toBe('other')
  })
})

describe('CSV export', () => {
  it('quotes fields and neutralises spreadsheet formulas', () => {
    const csv = toCsv([
      ['name', 'amount'],
      ['Asha, "A"', 500],
      ['=HYPERLINK("x")', '-1'],
      [null, undefined],
    ])
    expect(csv.startsWith('﻿')).toBe(true)
    const lines = csv.slice(1).trimEnd().split('\r\n')
    expect(lines[0]).toBe('name,amount')
    expect(lines[1]).toBe('"Asha, ""A""",500')
    expect(lines[2]).toBe(`"'=HYPERLINK(""x"")",'-1`)
    expect(lines[3]).toBe(',')
  })
})

describe('mock ids and WhatsApp payment-link button suffix', () => {
  it('derives deterministic Razorpay-shaped mock ids', () => {
    const a = mockId('mock_order_', 'seed-1')
    expect(a).toBe(mockId('mock_order_', 'seed-1'))
    expect(a).not.toBe(mockId('mock_order_', 'seed-2'))
    expect(a).toMatch(/^mock_order_[A-Za-z0-9]{14}$/)
  })
  it('sends only the part after https://rzp.io/ as the button parameter', () => {
    expect(paymentLinkButtonSuffix('https://rzp.io/i/AbCd123')).toBe('i/AbCd123')
    expect(paymentLinkButtonSuffix('https://rzp.io/rzp/XyZ')).toBe('rzp/XyZ')
    expect(paymentLinkButtonSuffix('https://example.com/x')).toBeUndefined()
  })
})
