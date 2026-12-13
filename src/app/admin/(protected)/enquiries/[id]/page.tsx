import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarPlus, Phone } from 'lucide-react'
import { requireRole, can } from '@/lib/auth/staff'
import { assignableStaff, getEnquiryDetail } from '@/lib/enquiries/admin'
import { PageHeader, Card, Chip, DetailList, StatusChip } from '@/components/admin/ui'
import { formatDate, formatPhone } from '@/lib/format'
import { signedPrivateUrl } from '@/lib/storage'
import { bookingProgress } from '../progress'
import { telLink, waLink } from '@/lib/phone'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { EnquiryEditForm } from './EnquiryEditForm'

export const metadata: Metadata = { title: 'Enquiry' }
export const instant = false

export default async function EnquiryDetailPage({ params }: PageProps<'/admin/enquiries/[id]'>) {
  const user = await requireRole('enquiries')
  const { id } = await params
  const detail = await getEnquiryDetail(user, id)
  if (!detail) notFound()
  const e = detail.enquiry
  const staff = can(user, 'enquiriesEdit') ? await assignableStaff() : []
  const patient = detail.patientId ? { id: detail.patientId } : null
  const booking = e.kind === 'booking'
  const appt = detail.appointment
  // Photos from the booking form are private: short-lived signed links only.
  const photos = await Promise.all(e.intake_photos.map(async (path) => ({ path, url: await signedPrivateUrl(path, 30 * 60) })))

  return (
    <>
      <PageHeader
        back={{ href: '/admin/enquiries', label: 'Enquiries' }}
        title={e.name}
        description={
          booking
            ? `Started booking online ${formatDate(e.created_at, 'dateTime')}`
            : `Received ${formatDate(e.created_at, 'dateTime')}${e.source_page ? ` from ${e.source_page}` : ''}`
        }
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
            {can(user, 'appointments') && user.role !== 'doctor' && !(booking && e.status === 'booked') && (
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
              ...(booking
                ? ([
                    ['Booking', <Chip key="b" tone={e.status === 'booked' ? 'green' : 'gold'}>{bookingProgress(e.status, appt)}</Chip>],
                    [
                      'Appointment',
                      appt ? (
                        <Link key="a" className="text-green-800 underline" href={`/admin/appointments/${appt.id}`}>
                          {appt.ref} · {formatDate(appt.start_at, 'dateTime')} · {appt.status}
                        </Link>
                      ) : null,
                    ],
                  ] as [string, React.ReactNode][])
                : []),
              ['Mobile', formatPhone(e.phone)],
              ['Email', e.email],
              [booking ? 'Consultation' : 'Concern', e.concern],
              ['Preferred time', e.preferred_time],
              ['Language', e.locale === 'hi' ? 'Hindi' : 'English'],
              ['Consent to contact', e.consent ? 'Yes' : 'No'],
              ['Existing patient', patient ? <Link key="p" className="text-green-800 underline" href={`/admin/patients/${patient.id}`}>View record</Link> : 'No'],
            ]}
          />
          {e.message && (
            <div className="mt-5">
              {booking && <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Concern</p>}
              <div className="rounded-xl bg-cream/60 p-4 text-sm leading-relaxed whitespace-pre-wrap">{e.message}</div>
            </div>
          )}
          {e.previous_treatment && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Previous treatment</p>
              <div className="rounded-xl bg-cream/60 p-4 text-sm leading-relaxed whitespace-pre-wrap">{e.previous_treatment}</div>
            </div>
          )}
          {photos.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Photos (links last 30 minutes)</p>
              <div className="flex flex-wrap gap-3">
                {photos.map((p, i) =>
                  p.url ? (
                    <a key={p.path} href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, signed, short-lived link */}
                      <img src={p.url} alt={`Photo ${i + 1}`} className="size-28 object-cover" />
                    </a>
                  ) : null,
                )}
              </div>
            </div>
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
