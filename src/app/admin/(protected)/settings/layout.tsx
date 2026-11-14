import { requireRole } from '@/lib/auth/staff'
import { PageHeader } from '@/components/admin/ui'
import { SettingsTabs } from './SettingsTabs'

export default async function SettingsLayout({ children }: LayoutProps<'/admin/settings'>) {
  await requireRole('settings')
  return (
    <>
      <PageHeader title="Settings" description="Clinic details, booking rules, staff access and integrations. Owner only." />
      <SettingsTabs />
      {children}
    </>
  )
}

export const instant = false
