import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarPlus, Phone } from 'lucide-react'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { requireRole, can, doctorScope } from '@/lib/auth/staff'
import { db, appointments, enquiries, patients, staff as staffTable } from '@/lib/db'
import { PageHeader, Card, DetailList, StatusChip } from '@/components/admin/ui'
import { formatDate, formatPhone } from '@/lib/format'
import { telLink, waLink } from '@/lib/phone'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { EnquiryEditForm } from './EnquiryEditForm'

export const metadata: Metadata = { title: 'Enquiry' }
export const instant = false

export default async function EnquiryDetailPage({ params }: PageProps<'/admin/enquiries/[id]'>) {
  const user = await requireRole('enquiries')
  const { id } = await params
  const e = db.select().from(enquiries).where(eq(enquiries.id, id)).get()
  if (!e) notFound()
  const staff = can(user, 'enquiriesEdit')
    ? db
        .select({ user_id: staffTable.user_id, full_name: staffTable.full_name })
        .from(staffTable)
        .where(eq(staffTable.active, true))
        .orderBy(asc(staffTable.full_name))
        .all()
    : []
  // A doctor only sees patients who have an appointment with them.
  const scope = doctorScope(user)
  const patient = db
    .select({ id: patients.id })
    .from(patients)
    .where(
      and(
        eq(patients.phone, e.phone),
        scope
          ? inArray(patients.id, db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId)))
          : undefined,
      ),
    )
    .get()

  return (
    <>
      <PageHeader
        back={{ href: '/admin/enquiries', label: 'Enquiries' }}
        title={e.name}
        description={`Received ${formatDate(e.created_at, 'dateTime')}${e.source_page ? ` from ${e.source_page}` : ''}`}
        actions={
          <>
            <a href={telLink(e.phone)} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700">
              <Phone className="size-4" aria-hidden /> Call
            </a>
            <a
              href={waLink(e.phone, `Hello ${e.name}, this is KeshDerma Clinic replying to your enquiry.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1fa855] px-4 text-sm font-semibold text-white"
            >
              <WhatsAppIcon size={16} /> WhatsApp
            </a>
            {can(user, 'appointments') && user.role !== 'doctor' && (
              <Link
                href={`/admin/appointments/new?phone=${encodeURIComponent(e.phone)}&name=${encodeURIComponent(e.name)}&enquiry=${e.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-green-700 px-4 text-sm font-semibold text-white"
              >
                <CalendarPlus className="size-4" aria-hidden /> Book appointment
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Card title="Details">
          <DetailList
            items={[
              ['Status', <StatusChip key="s" status={e.status} />],
              ['Mobile', formatPhone(e.phone)],
              ['Email', e.email],
              ['Concern', e.concern],
              ['Preferred time', e.preferred_time],
              ['Language', e.locale === 'hi' ? 'Hindi' : 'English'],
              ['Consent to contact', e.consent ? 'Yes' : 'No'],
              ['Existing patient', patient ? <Link key="p" className="text-green-800 underline" href={`/admin/patients/${patient.id}`}>View record</Link> : 'No'],
            ]}
          />
          {e.message && (
            <div className="mt-5 rounded-xl bg-cream/60 p-4 text-sm leading-relaxed whitespace-pre-wrap">{e.message}</div>
          )}
        </Card>
        {can(user, 'enquiriesEdit') && (
          <Card title="Follow-up">
            <EnquiryEditForm
              enquiry={{ id: e.id, status: e.status, assigned_to: e.assigned_to, notes: e.notes }}
              staff={staff.map((s) => ({ id: s.user_id, name: s.full_name }))}
            />
          </Card>
        )}
      </div>
    </>
  )
}
