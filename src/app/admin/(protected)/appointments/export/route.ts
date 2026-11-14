import type { NextRequest } from 'next/server'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { parseFilters, queryAppointments, SOURCE_LABELS, STATUS_LABELS } from '@/lib/booking/admin'

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  // Quote everything; neutralise spreadsheet formulas (CSV injection).
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}

/** CSV export of the current appointment filters (RLS applies: doctors export only their own). */
export async function GET(request: NextRequest) {
  const user = await requireRole('appointments')
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries())
  const f = parseFilters(sp)
  const { rows } = await queryAppointments(f, { all: true })
  const header = ['Ref', 'Date', 'Time', 'Patient', 'Phone', 'Service', 'Mode', 'Status', 'Arrived', 'Source', 'Payment', 'Fee (INR)', 'Concern', 'Booked at']
  const lines = rows.map((a) =>
    [
      a.ref,
      formatDate(a.start_at, 'date'),
      formatDate(a.start_at, 'time'),
      a.patient.name,
      a.patient.phone,
      tx(a.service?.name as never, 'en'),
      a.mode === 'video' ? 'Video' : 'In clinic',
      STATUS_LABELS[a.status] ?? a.status,
      a.arrived_at ? formatDate(a.arrived_at, 'time') : '',
      SOURCE_LABELS[a.source] ?? a.source,
      a.payment_mode === 'online' ? 'Online' : 'At clinic',
      (a.fee_paise / 100).toFixed(2),
      a.concern ?? '',
      formatDate(a.created_at, 'dateTime'),
    ]
      .map(cell)
      .join(','),
  )
  await audit(user, 'appointment.export', 'appointment', null, { after: { filters: f, rows: rows.length } })
  const csv = '﻿' + [header.map(cell).join(','), ...lines].join('\r\n') + '\r\n'
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="appointments-${stamp}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
