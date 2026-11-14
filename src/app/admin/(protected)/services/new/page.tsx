import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { PageHeader, Card } from '@/components/admin/ui'
import { ServiceForm } from '@/components/booking/admin/ServiceForm'
import { saveService } from '../actions'

export const metadata: Metadata = { title: 'New service' }
export const instant = false

export default async function NewServicePage() {
  await requireRole('servicesEdit')
  return (
    <>
      <PageHeader back={{ href: '/admin/services', label: 'Services & fees' }} title="New service" />
      <Card>
        <ServiceForm
          action={saveService.bind(null, null)}
          values={{
            slug: '',
            name_en: '',
            name_hi: '',
            description_en: '',
            description_hi: '',
            duration_min: 20,
            fee_rupees: 0,
            modes: ['in_clinic'],
            payment_options: 'both',
            sac_code: '999312',
            gst_rate: 0,
            brand: 'both',
            show_online: true,
            active: true,
            sort: 10,
          }}
        />
      </Card>
    </>
  )
}
