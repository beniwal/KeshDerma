import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { getClinicFresh } from '@/lib/settings'
import { ClinicForm } from './ClinicForm'

export const metadata: Metadata = { title: 'Clinic settings' }
export const instant = false

export default async function ClinicSettingsPage() {
  await requireRole('settings')
  const clinic = await getClinicFresh()
  return <ClinicForm clinic={clinic} />
}
