import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole, can } from '@/lib/auth/staff'
import { sessionDb } from '@/lib/supabase/clients'
import { PageHeader, Card } from '@/components/admin/ui'
import { isI18nText, tx } from '@/lib/i18n-text'
import { ServiceForm } from '@/components/booking/admin/ServiceForm'
import { saveService } from '../actions'

export const metadata: Metadata = { title: 'Edit service' }
export const instant = false

export default async function EditServicePage({ params }: PageProps<'/admin/services/[id]'>) {
  const user = await requireRole('services')
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const db = await sessionDb()
  const { data: s } = await db.from('services').select('*').eq('id', id).maybeSingle()
  if (!s) notFound()
  const canEdit = can(user, 'servicesEdit')
  const hi = (v: unknown) => (isI18nText(v) ? (v.hi ?? '') : '')
  return (
    <>
      <PageHeader
        back={{ href: '/admin/services', label: 'Services & fees' }}
        title={tx(s.name, 'en')}
        description={canEdit ? `Booking link: /en/book?service=${s.slug}` : 'View only. The owner can change services and fees.'}
      />
      <Card>
        <ServiceForm
          action={saveService.bind(null, s.id)}
          readOnly={!canEdit}
          values={{
            slug: s.slug,
            name_en: tx(s.name, 'en'),
            name_hi: hi(s.name),
            description_en: tx(s.description, 'en'),
            description_hi: hi(s.description),
            duration_min: s.duration_min,
            fee_rupees: s.fee_paise / 100,
            modes: s.modes,
            payment_options: s.payment_options,
            sac_code: s.sac_code,
            gst_rate: Number(s.gst_rate),
            brand: s.brand,
            show_online: s.show_online,
            active: s.active,
            sort: s.sort,
          }}
        />
      </Card>
    </>
  )
}
