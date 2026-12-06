'use client'
import { usePathname } from 'next/navigation'
import { Tabs } from '@/components/admin/ui'

const ITEMS = [
  { key: 'clinic', label: 'Clinic', href: '/admin/settings' },
  { key: 'booking', label: 'Booking policy', href: '/admin/settings/booking' },
  { key: 'site', label: 'Website', href: '/admin/settings/site' },
  { key: 'staff', label: 'Staff', href: '/admin/settings/staff' },
  { key: 'email', label: 'Email', href: '/admin/settings/email' },
  { key: 'integrations', label: 'Integrations', href: '/admin/settings/integrations' },
  { key: 'audit', label: 'Audit log', href: '/admin/settings/audit' },
]

export function SettingsTabs() {
  const pathname = usePathname()
  const active = ITEMS.slice(1).find((i) => pathname.startsWith(i.href))?.key ?? 'clinic'
  return <Tabs items={ITEMS} active={active} />
}
