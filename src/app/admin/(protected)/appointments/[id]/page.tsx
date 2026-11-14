import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Phone } from 'lucide-react'
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm'
import { requireRole, doctorScope } from '@/lib/auth/staff'
import { db, appointments, notification_log, payments } from '@/lib/db'
import { PageHeader, Card, DetailList, StatusChip, Chip, Textarea, Checkbox, Input, Field, EmptyState } from '@/components/admin/ui'
import { Dialog, SubmitButton, CopyButton } from '@/components/admin/client'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatDate, formatINR, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { telLink, waLink } from '@/lib/phone'
import { istToday, isISODate } from '@/lib/time'
import { getBookingSettingsFresh } from '@/lib/settings'
import { loadAppointment, paidPaiseFor, absoluteManageUrl, msgLocale } from '@/lib/booking/notices'
import { loadAvailability } from '@/lib/booking/data'
import { signedManageToken } from '@/lib/booking/tokens'
import { isHoldExpired, isLive, refundAmount, refundPercentFor } from '@/lib/booking/policy'
import { SOURCE_LABELS, STATUS_LABELS } from '@/lib/booking/admin'
import { ActionForm } from '@/components/booking/admin/forms'
import { DateStrip } from '@/components/booking/DateStrip'
import { SlotGroups, dateChips, firstOpenDate } from '@/components/booking/SlotPicker'
import { appointmentAction, cancelByStaff, rescheduleByStaff, saveNotes } from '../actions'

export const metadata: Metadata = { title: 'Appointment' }
export const instant = false

const NOTICES: Record<string, string> = {
  created: 'Booking created.',
  rescheduled: 'Appointment moved. This is the new booking; the old one is kept as “cancelled · rescheduled”.',
}

export default async function AppointmentDetailPage({ params, searchParams }: PageProps<'/admin/appointments/[id]'>) {
  const user = await requireRole('appointments')
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const ctx = await loadAppointment(id)
  if (!ctx) notFound()
  // A doctor only finds their own appointments.
  const scope = doctorScope(user)
  if (scope && ctx.appt.doctor_id !== scope.doctorId) notFound()
  const a = ctx.appt
  const now = new Date()

  // Visit history: doctors see only the visits they took.
  const history = db.query.appointments.findMany({
    columns: { id: true, ref: true, start_at: true, status: true },
    with: { service: { columns: { name: true } } },
    where: and(eq(appointments.patient_id, a.patient_id), ne(appointments.id, a.id), scope ? eq(appointments.doctor_id, scope.doctorId) : undefined),
    orderBy: [desc(appointments.start_at)],
    limit: 12,
  }).sync()
  const paymentRows = db
    .select({
      id: payments.id,
      amount_paise: payments.amount_paise,
      refunded_paise: payments.refunded_paise,
      status: payments.status,
      method: payments.method,
      provider: payments.provider,
      paid_at: payments.paid_at,
      created_at: payments.created_at,
    })
    .from(payments)
    .where(eq(payments.appointment_id, a.id))
    .orderBy(asc(payments.created_at))
    .all()
  const messages = db
    .select({
      id: notification_log.id,
      channel: notification_log.channel,
      template: notification_log.template,
      status: notification_log.status,
      error: notification_log.error,
      created_at: notification_log.created_at,
      recipient: notification_log.recipient,
    })
    .from(notification_log)
    .where(inArray(notification_log.appointment_id, [a.id, ...(a.rescheduled_from ? [a.rescheduled_from] : [])]))
    .orderBy(desc(notification_log.created_at))
    .limit(40)
    .all()
  const child = db.select({ id: appointments.id, ref: appointments.ref }).from(appointments).where(eq(appointments.rescheduled_from, a.id)).get()
  const [money, settings] = await Promise.all([paidPaiseFor(a.id), getBookingSettingsFresh()])

  const live = isLive(a, now)
  const started = Date.parse(a.start_at) <= now.getTime()
  const netPaid = Math.max(0, money.paid - money.refunded)
  const policyPercent = refundPercentFor(a.start_at, now, settings)
  const locale = msgLocale(a.locale)
  const patientLink = absoluteManageUrl(locale, signedManageToken(a.id, a.start_at))
  const notice = typeof sp.notice === 'string' ? NOTICES[sp.notice] : undefined
  const base = `/admin/appointments/${a.id}`
  const t = dictionaryFor('en').booking

  // Reschedule picker (staff rules: no lead time, longer horizon, cap ignored).
  let picker: React.ReactNode = null
  if (live && sp.reschedule === '1') {
    const today = istToday(now)
    const days = await loadAvailability(ctx.doctor, ctx.service, today, 60, { staff: true, excludeAppointmentId: a.id, now })
    const dateParam = typeof sp.date === 'string' && isISODate(sp.date) ? sp.date : null
    const selected = dateParam && days.some((d) => d.date === dateParam) ? dateParam : firstOpenDate(days)
    const day = days.find((d) => d.date === selected)
    const time = typeof sp.time === 'string' ? sp.time : null
    const slot = day && time ? day.slots.find((s) => s.label === time && s.available) : undefined
    picker = (
      <Card title="Move to a new time">
        <DateStrip
          chips={dateChips(days, { locale: 'en', today, selected: selected ?? null, t: t.time, hrefFor: (d) => `${base}?reschedule=1&date=${d}#reschedule` })}
          labels={{ earlier: 'Earlier', later: 'Later', dates: 'Date' }}
        />
        <div className="mt-4">
          {day && day.availableCount > 0 ? (
            <SlotGroups day={day} locale="en" t={t.time} selectedStart={slot?.start} hrefFor={(label) => `${base}?reschedule=1&date=${day.date}&time=${label}#reschedule`} />
          ) : (
            <p className="text-sm text-muted">No free times on this day.</p>
          )}
        </div>
        {slot && (
          <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
            <p className="mb-3 text-sm font-semibold">
              Move {ctx.patient.name} to {formatDate(slot.start, 'weekdayDate')}, {formatDate(slot.start, 'time')}?
            </p>
            <ActionForm action={rescheduleByStaff.bind(null, a.id)} submit="Confirm new time" pendingLabel="Moving…">
              <input type="hidden" name="start" value={slot.start} />
              <Checkbox name="notify" defaultChecked label="Send the patient a WhatsApp/email update" />
            </ActionForm>
          </div>
        )}
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        back={{ href: '/admin/appointments', label: 'Appointments' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {ctx.patient.name}
            <StatusChip status={a.status} label={STATUS_LABELS[a.status]} />
            {a.arrived_at && a.status === 'confirmed' && <Chip tone="blue">Arrived {formatDate(a.arrived_at, 'time')}</Chip>}
          </span>
        }
        description={`${tx(ctx.service.name, 'en')} · ${formatDate(a.start_at, 'weekdayDate')}, ${formatDate(a.start_at, 'time')} · Ref ${a.ref}`}
      />
      {notice && (
        <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
          {notice}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card title="Appointment">
            <DetailList
              items={[
                ['When', `${formatDate(a.start_at, 'weekdayDate')}, ${formatDate(a.start_at, 'time')} – ${formatDate(a.end_at, 'time')}`],
                ['Service', `${tx(ctx.service.name, 'en')} (${ctx.service.duration_min} min)`],
                ['Consultation', a.mode === 'video' ? 'Video' : 'In clinic'],
                ['Doctor', tx(ctx.doctor.name, 'en')],
                ['Source', SOURCE_LABELS[a.source] ?? a.source],
                ['Payment', `${a.fee_paise > 0 ? formatINR(a.fee_paise) : 'Free'} · ${a.payment_mode === 'online' ? 'prepaid online' : 'at clinic'}`],
                ['Message language', a.locale === 'hi' ? 'Hindi' : 'English'],
                ...(a.status === 'held' && a.hold_expires_at
                  ? ([['Hold', isHoldExpired(a, now) ? 'Expired' : `Until ${formatDate(a.hold_expires_at, 'time')}`]] as [string, string][])
                  : []),
                ...(a.concern ? ([['Concern', a.concern]] as [string, string][]) : []),
                ...(a.status === 'cancelled'
                  ? ([['Cancelled', `${a.cancelled_at ? formatDate(a.cancelled_at, 'dateTime') : ''} by ${a.cancelled_by ?? '—'}${a.cancel_reason ? ` · ${a.cancel_reason}` : ''}`]] as [string, string][])
                  : []),
                ...(a.rescheduled_from
                  ? ([['Moved from', <Link key="f" className="text-green-800 underline" href={`/admin/appointments/${a.rescheduled_from}`}>previous booking</Link>]] as [string, React.ReactNode][])
                  : []),
                ...(child ? ([['Moved to', <Link key="t" className="text-green-800 underline" href={`/admin/appointments/${child.id}`}>{child.ref}</Link>]] as [string, React.ReactNode][]) : []),
                ['Booked', formatDate(a.created_at, 'dateTime')],
              ]}
            />
          </Card>

          <Card title="Actions">
            <ActionForm action={appointmentAction.bind(null, a.id)}>
              <div className="flex flex-wrap gap-2">
                {(a.status === 'held' || a.status === 'expired') && (
                  <SubmitButton name="op" value="confirm" pendingLabel="Confirming…">
                    Confirm (pay at clinic)
                  </SubmitButton>
                )}
                {a.status === 'confirmed' && !a.arrived_at && (
                  <SubmitButton name="op" value="arrived" variant="light" pendingLabel="Saving…">
                    Mark arrived
                  </SubmitButton>
                )}
                {a.status === 'confirmed' && (
                  <SubmitButton name="op" value="completed" variant="light" pendingLabel="Saving…">
                    Mark completed
                  </SubmitButton>
                )}
                {a.status === 'confirmed' && started && !a.arrived_at && (
                  <SubmitButton name="op" value="no_show" variant="light" pendingLabel="Saving…" confirm="Mark this patient as a no-show?">
                    No-show
                  </SubmitButton>
                )}
                {a.status === 'confirmed' && (
                  <SubmitButton name="op" value="resend" variant="light" pendingLabel="Sending…">
                    Resend confirmation
                  </SubmitButton>
                )}
              </div>
            </ActionForm>
            {live && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <Link href={`${base}?reschedule=1#reschedule`} className="inline-flex h-10 items-center rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
                  Reschedule
                </Link>
                <Dialog trigger="Cancel appointment" title="Cancel appointment" triggerClassName="text-danger">
                  <ActionForm action={cancelByStaff.bind(null, a.id)} submit="Cancel appointment" variant="danger" pendingLabel="Cancelling…">
                    <Field label="Reason" name="reason">
                      <Input name="reason" placeholder="e.g. Doctor unavailable, patient request" />
                    </Field>
                    {netPaid > 0 ? (
                      user.role === 'owner' ? (
                        <Field label="Refund %" name="refund_percent" hint={`Policy now: ${policyPercent}% (${formatINR(refundAmount(netPaid, policyPercent))} of ${formatINR(netPaid)} paid). Use 100 when the clinic cancels.`}>
                          <Input name="refund_percent" type="number" min={0} max={100} defaultValue={policyPercent} />
                        </Field>
                      ) : (
                        <p className="rounded-xl bg-cream px-3 py-2 text-sm">
                          Policy refund: {policyPercent}% ({formatINR(refundAmount(netPaid, policyPercent))} of {formatINR(netPaid)} paid). Only the owner can change it.
                        </p>
                      )
                    ) : (
                      <p className="rounded-xl bg-cream px-3 py-2 text-sm">Nothing was paid online, so there is no refund.</p>
                    )}
                    <Checkbox name="notify" defaultChecked label="Notify the patient on WhatsApp/email" />
                  </ActionForm>
                </Dialog>
              </div>
            )}
          </Card>

          <div id="reschedule" className="scroll-mt-24">
            {picker}
          </div>

          <Card title="Internal notes">
            <ActionForm action={saveNotes.bind(null, a.id)} submit="Save notes" pendingLabel="Saving…">
              <Textarea name="internal_notes" defaultValue={a.internal_notes ?? ''} placeholder="Visible to staff only" rows={4} />
            </ActionForm>
          </Card>

          <Card title="Messages" padded={false}>
            {messages.length ? (
              <ol className="divide-y divide-line">
                {messages.map((m) => (
                  <li key={m.id} className="flex items-start gap-3 px-5 py-3 text-sm">
                    <Chip tone={m.channel === 'whatsapp' ? 'green' : 'blue'}>{m.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</Chip>
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{m.template.replace(/_/g, ' ')}</span>
                      <span className="block text-xs text-muted">
                        {formatDate(m.created_at, 'dateTime')} · {m.recipient}
                        {m.error ? ` · ${m.error}` : ''}
                      </span>
                    </span>
                    <StatusChip status={m.status} />
                  </li>
                ))}
              </ol>
            ) : (
              <div className="p-5">
                <EmptyState title="No messages yet" />
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Patient" actions={<Link href={`/admin/patients/${ctx.patient.id}`} className="text-sm font-semibold text-green-800">Profile →</Link>}>
            <p className="text-lg font-semibold">{ctx.patient.name}</p>
            <p className="text-sm text-muted">{formatPhone(ctx.patient.phone)}</p>
            {ctx.patient.email && <p className="text-sm text-muted">{ctx.patient.email}</p>}
            <div className="mt-3 flex gap-2">
              <a href={telLink(ctx.patient.phone)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-sm font-semibold">
                <Phone className="size-4" aria-hidden /> Call
              </a>
              <a href={waLink(ctx.patient.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1fa855] px-3 text-sm font-semibold text-white">
                <WhatsAppIcon size={16} /> WhatsApp
              </a>
            </div>
            {live && (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-cream px-3 py-2 text-xs">
                <span className="text-muted">Patient&apos;s reschedule/cancel link</span>
                <CopyButton text={patientLink} label="Copy link" />
              </div>
            )}
            <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Visit history</h3>
            {history.length ? (
              <ul className="mt-2 space-y-1.5 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2">
                    <Link href={`/admin/appointments/${h.id}`} className="hover:underline">
                      {formatDate(h.start_at, 'date')} · {tx(h.service?.name, 'en')}
                    </Link>
                    <StatusChip status={h.status} label={STATUS_LABELS[h.status]} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">First visit.</p>
            )}
          </Card>

          <Card title="Payments" padded={false}>
            {paymentRows.length ? (
              <ul className="divide-y divide-line">
                {paymentRows.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span>
                      <span className="font-semibold">{formatINR(p.amount_paise)}</span>
                      {p.refunded_paise > 0 && <span className="text-muted"> · refunded {formatINR(p.refunded_paise)}</span>}
                      <span className="block text-xs text-muted">
                        {p.method ?? p.provider} · {formatDate(p.paid_at ?? p.created_at, 'dateTime')}
                      </span>
                    </span>
                    <StatusChip status={p.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-muted">{a.payment_mode === 'online' ? 'No payment recorded yet.' : 'To be paid at the clinic.'}</p>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
