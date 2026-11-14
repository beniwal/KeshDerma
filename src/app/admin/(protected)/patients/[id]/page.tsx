import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarPlus, Phone } from 'lucide-react'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { requireRole, can, doctorScope } from '@/lib/auth/staff'
import { db, appointments, invoices as invoicesTable, patients, payments as paymentsTable, testimonials } from '@/lib/db'
import { PageHeader, Card, DetailList, StatusChip, EmptyState, Field, Input, Select, Textarea } from '@/components/admin/ui'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { StarRating } from '@/components/ui/primitives'
import { formatDate, formatINR, formatPhone } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { telLink, waLink } from '@/lib/phone'
import { STATUS_LABELS, SOURCE_LABELS } from '@/lib/booking/admin'
import { ActionForm } from '@/components/booking/admin/forms'
import { updatePatient } from '../actions'

export const metadata: Metadata = { title: 'Patient' }
export const instant = false

export default async function PatientDetailPage({ params }: PageProps<'/admin/patients/[id]'>) {
  const user = await requireRole('patients')
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const p = db.select().from(patients).where(eq(patients.id, id)).get()
  if (!p) notFound()
  // Doctors see only patients who have an appointment with them, and only those visits and payments.
  const scope = doctorScope(user)
  const ownAppointments = scope ? db.select({ id: appointments.id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId)) : undefined

  const visits = db.query.appointments.findMany({
    columns: { id: true, ref: true, start_at: true, status: true, mode: true, source: true, fee_paise: true, payment_mode: true },
    with: { service: { columns: { name: true } } },
    where: and(eq(appointments.patient_id, id), scope ? eq(appointments.doctor_id, scope.doctorId) : undefined),
    orderBy: [desc(appointments.start_at)],
  }).sync()
  if (scope && !visits.length) notFound()
  const payments = can(user, 'payments')
    ? db
        .select({
          id: paymentsTable.id,
          amount_paise: paymentsTable.amount_paise,
          refunded_paise: paymentsTable.refunded_paise,
          status: paymentsTable.status,
          method: paymentsTable.method,
          provider: paymentsTable.provider,
          purpose: paymentsTable.purpose,
          paid_at: paymentsTable.paid_at,
          created_at: paymentsTable.created_at,
        })
        .from(paymentsTable)
        .where(and(eq(paymentsTable.patient_id, id), ownAppointments ? inArray(paymentsTable.appointment_id, ownAppointments) : undefined))
        .orderBy(desc(paymentsTable.created_at))
        .all()
    : []
  const invoices = can(user, 'payments')
    ? db
        .select({ id: invoicesTable.id, number: invoicesTable.number, kind: invoicesTable.kind, total_paise: invoicesTable.total_paise, issued_at: invoicesTable.issued_at })
        .from(invoicesTable)
        .where(eq(invoicesTable.patient_id, id))
        .orderBy(desc(invoicesTable.issued_at))
        .all()
    : []
  const feedback = can(user, 'feedback')
    ? db
        .select({ id: testimonials.id, rating: testimonials.rating, body: testimonials.body, status: testimonials.status, created_at: testimonials.created_at })
        .from(testimonials)
        .where(eq(testimonials.patient_id, id))
        .orderBy(desc(testimonials.created_at))
        .all()
    : []
  const editable = user.role === 'owner' || user.role === 'reception'
  const live = visits.filter((v) => v.status !== 'expired')

  return (
    <>
      <PageHeader
        back={{ href: '/admin/patients', label: 'Patients' }}
        title={p.name}
        description={`${formatPhone(p.phone)}${p.email ? ` · ${p.email}` : ''} · patient since ${formatDate(p.created_at, 'date')}`}
        actions={
          <>
            <a href={telLink(p.phone)} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold">
              <Phone className="size-4" aria-hidden /> Call
            </a>
            <a href={waLink(p.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1fa855] px-4 text-sm font-semibold text-white">
              <WhatsAppIcon size={16} /> WhatsApp
            </a>
            {user.role !== 'doctor' && (
              <Link
                href={`/admin/appointments/new?${new URLSearchParams({ phone: p.phone, name: p.name })}`}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white"
              >
                <CalendarPlus className="size-4" aria-hidden /> Book
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card title={`Visits (${live.length})`} padded={false}>
            {live.length ? (
              <ul className="divide-y divide-line">
                {live.map((v) => (
                  <li key={v.id}>
                    <Link href={`/admin/appointments/${v.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-ivory/70">
                      <span className="w-28 shrink-0">
                        <span className="block font-semibold tabular-nums">{formatDate(v.start_at, 'date')}</span>
                        <span className="text-xs text-muted">{formatDate(v.start_at, 'time')}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{tx(v.service?.name, 'en')}</span>
                        <span className="text-xs text-muted">
                          {v.mode === 'video' ? 'Video' : 'In clinic'} · {SOURCE_LABELS[v.source]} · {v.fee_paise > 0 ? formatINR(v.fee_paise) : 'Free'} · <span className="font-mono">{v.ref}</span>
                        </span>
                      </span>
                      <StatusChip status={v.status} label={STATUS_LABELS[v.status]} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-5">
                <EmptyState title="No visits yet" />
              </div>
            )}
          </Card>

          {can(user, 'payments') && (
            <Card title="Payments & invoices" padded={false}>
              {payments.length || invoices.length ? (
                <ul className="divide-y divide-line text-sm">
                  {payments.map((pay) => (
                    <li key={pay.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <span>
                        <span className="font-semibold">{formatINR(pay.amount_paise)}</span> · {pay.purpose}
                        {pay.refunded_paise > 0 && <span className="text-muted"> · refunded {formatINR(pay.refunded_paise)}</span>}
                        <span className="block text-xs text-muted">
                          {pay.method ?? pay.provider} · {formatDate(pay.paid_at ?? pay.created_at, 'dateTime')}
                        </span>
                      </span>
                      <StatusChip status={pay.status} />
                    </li>
                  ))}
                  {invoices.map((inv) => (
                    <li key={inv.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <span>
                        <span className="font-semibold">{inv.number}</span> · {inv.kind === 'credit_note' ? 'Credit note' : 'Invoice'}
                        <span className="block text-xs text-muted">
                          {formatDate(inv.issued_at, 'date')} · {formatINR(inv.total_paise)}
                        </span>
                      </span>
                      <a href={`/api/invoices/${inv.id}`} className="rounded-full border border-line-strong px-3 py-1.5 text-xs font-semibold hover:border-green-700">
                        PDF
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-muted">No payments recorded.</p>
              )}
            </Card>
          )}

          {can(user, 'feedback') && feedback.length > 0 && (
            <Card title="Feedback" padded={false}>
              <ul className="divide-y divide-line text-sm">
                {feedback.map((f) => (
                  <li key={f.id} className="space-y-1 px-5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      {f.rating ? <StarRating value={f.rating} size={14} /> : <span />}
                      <StatusChip status={f.status} />
                    </div>
                    {f.body && <p className="text-ink/85">{f.body}</p>}
                    <p className="text-xs text-muted">{formatDate(f.created_at, 'date')}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <Card title="Details">
          {editable ? (
            <ActionForm action={updatePatient.bind(null, p.id)} submit="Save patient" pendingLabel="Saving…">
              <Field label="Name" name="name" required>
                <Input name="name" defaultValue={p.name} required />
              </Field>
              <Field label="Mobile" name="phone_display" hint="The mobile number identifies the patient and cannot be changed here.">
                <Input name="phone_display" defaultValue={formatPhone(p.phone)} disabled />
              </Field>
              <Field label="Email" name="email">
                <Input name="email" type="email" defaultValue={p.email ?? ''} />
              </Field>
              <Field label="Message language" name="locale">
                <Select name="locale" defaultValue={p.locale}>
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </Select>
              </Field>
              <Field label="Notes" name="notes" hint="Staff only. Avoid detailed clinical notes here.">
                <Textarea name="notes" defaultValue={p.notes ?? ''} rows={5} />
              </Field>
            </ActionForm>
          ) : (
            <DetailList
              items={[
                ['Mobile', formatPhone(p.phone)],
                ['Email', p.email ?? '—'],
                ['Language', p.locale === 'hi' ? 'Hindi' : 'English'],
                ['Notes', p.notes ?? '—'],
              ]}
            />
          )}
        </Card>
      </div>
    </>
  )
}
