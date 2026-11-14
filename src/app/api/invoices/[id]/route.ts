import type { NextRequest } from 'next/server'
import { serviceDb } from '@/lib/supabase/clients'
import { verifySignedValue } from '@/lib/security/tokens'
import { requireRole } from '@/lib/auth/staff'
import { getInvoicePdf, invoiceFileName } from '@/lib/invoices'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Invoice / credit note PDF download.
 * Patients: ?t=<signValue(id, 7 days)> (from receipts and the manage page).
 * Staff: a signed-in session with the "payments" permission (no token needed).
 */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/invoices/[id]'>) {
  const { id } = await ctx.params
  if (!UUID_RE.test(id)) return new Response('Not found', { status: 404 })

  const token = request.nextUrl.searchParams.get('t')
  if (token) {
    if (verifySignedValue(token) !== id) return new Response('This download link has expired or is invalid.', { status: 403 })
  } else {
    await requireRole('payments')
  }

  const { data: invoice } = await serviceDb().from('invoices').select('*').eq('id', id).maybeSingle()
  if (!invoice) return new Response('Not found', { status: 404 })
  const bytes = await getInvoicePdf(invoice)
  const download = request.nextUrl.searchParams.get('download') === '1'
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${invoiceFileName(invoice)}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  })
}
