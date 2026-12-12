import { eq } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok } from '@/lib/api/v1/http'
import type { InvoiceUrlResponse } from '@/lib/api/v1/contract/staff'
import { db, appointments, invoices } from '@/lib/db'
import { doctorScope } from '@/lib/auth/staff-core'
import { invoiceDownloadUrl } from '@/lib/invoices'

const TTL_SECONDS = 10 * 60

/** A short-lived link to the invoice or credit note PDF, to open in the phone's browser or share. */
export const GET = withApi<{ id: string }>({ auth: 'staff', permission: 'payments' }, async ({ staff, params }) => {
  const invoice = /^[0-9a-f-]{36}$/i.test(params.id)
    ? (await db.select({ id: invoices.id, appointment_id: invoices.appointment_id }).from(invoices).where(eq(invoices.id, params.id)))[0]
    : undefined
  const scope = doctorScope(staff)
  const doctorId = scope && invoice?.appointment_id
    ? (await db.select({ doctor_id: appointments.doctor_id }).from(appointments).where(eq(appointments.id, invoice.appointment_id)))[0]?.doctor_id
    : undefined
  if (!invoice || (scope && doctorId !== scope.doctorId)) throw new ApiError(404, 'not_found', 'Invoice not found.')
  const response: InvoiceUrlResponse = { url: invoiceDownloadUrl(invoice.id, TTL_SECONDS), expires_in: TTL_SECONDS }
  return ok(response)
})
