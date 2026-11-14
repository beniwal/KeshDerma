import { clientIp, rateLimit } from '@/lib/security/guard'
import { appointmentIdForToken } from '@/lib/booking/tokens'
import { loadAppointment, messageInput } from '@/lib/booking/notices'
import { appointmentIcs } from '@/lib/notify/templates/booking'

/** .ics download for the manage link (Apple Calendar, Outlook). Private, never cached. */
export async function GET(_req: Request, ctx: RouteContext<'/[locale]/appointment/[token]/ics'>) {
  const { token } = await ctx.params
  if (!(await rateLimit('manage-view', await clientIp(), 60, 600))) return new Response('Too many requests', { status: 429 })
  const id = await appointmentIdForToken(token)
  const appt = id ? await loadAppointment(id) : null
  if (!appt) return new Response('Not found', { status: 404, headers: { 'X-Robots-Tag': 'noindex' } })
  const input = await messageInput(appt, { manageToken: token })
  const cancelled = appt.appt.status === 'cancelled' || appt.appt.status === 'expired'
  return new Response(appointmentIcs(input, { cancel: cancelled }), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="keshderma-${appt.appt.ref}.ics"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
