import { addDays, utcToIstParts, type ISODate } from '@/lib/time'

/** Pure reporting helpers for the admin payments screens and CSV exports (unit tested). */
export const METHODS = ['upi', 'card', 'netbanking', 'wallet', 'cash', 'other'] as const

export type DayTotals = {
  date: ISODate
  count: number
  grossPaise: number
  refundsPaise: number
  netPaise: number
  byMethod: Record<(typeof METHODS)[number], number>
}

const emptyMethods = () => ({ upi: 0, card: 0, netbanking: 0, wallet: 0, cash: 0, other: 0 })

export function methodBucket(method: string | null): (typeof METHODS)[number] {
  return method && (METHODS as readonly string[]).includes(method) ? (method as (typeof METHODS)[number]) : 'other'
}

/** Pure aggregation by IST calendar day (exported for tests). */
export function aggregateDaily(
  from: ISODate,
  to: ISODate,
  payments: { paid_at: string | null; amount_paise: number; method: string | null }[],
  refunds: { created_at: string; amount_paise: number }[],
): DayTotals[] {
  const days = new Map<ISODate, DayTotals>()
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days.set(d, { date: d, count: 0, grossPaise: 0, refundsPaise: 0, netPaise: 0, byMethod: emptyMethods() })
  }
  for (const p of payments) {
    if (!p.paid_at) continue
    const day = days.get(utcToIstParts(new Date(p.paid_at)).date)
    if (!day) continue
    day.count += 1
    day.grossPaise += p.amount_paise
    day.byMethod[methodBucket(p.method)] += p.amount_paise
  }
  for (const r of refunds) {
    const day = days.get(utcToIstParts(new Date(r.created_at)).date)
    if (day) day.refundsPaise += r.amount_paise
  }
  for (const d of days.values()) d.netPaise = d.grossPaise - d.refundsPaise
  return [...days.values()].reverse()
}

/** RFC 4180 CSV with spreadsheet formula injection neutralised. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v == null) return ''
    let s = String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`
}

export function csvResponse(name: string, body: string): Response {
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
