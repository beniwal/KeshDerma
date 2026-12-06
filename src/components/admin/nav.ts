import type { Permission } from '@/lib/auth/staff'

export type AdminNavItem = {
  key: string
  href: string
  label: string
  icon:
    | 'dashboard'
    | 'calendar'
    | 'users'
    | 'clock'
    | 'stethoscope'
    | 'wallet'
    | 'inbox'
    | 'book'
    | 'quote'
    | 'images'
    | 'bell'
    | 'settings'
    | 'layers'
    | 'doctor'
    | 'text'
  permission: Permission
  group: 'front' | 'content' | 'system'
  /** Shown in the phone bottom bar when the role can see it (first four win). */
  mobile?: boolean
}

export const ADMIN_NAV: AdminNavItem[] = [
  { key: 'dashboard', href: '/admin', label: 'Dashboard', icon: 'dashboard', permission: 'dashboard', group: 'front', mobile: true },
  { key: 'appointments', href: '/admin/appointments', label: 'Appointments', icon: 'calendar', permission: 'appointments', group: 'front', mobile: true },
  { key: 'patients', href: '/admin/patients', label: 'Patients', icon: 'users', permission: 'patients', group: 'front' },
  { key: 'enquiries', href: '/admin/enquiries', label: 'Enquiries', icon: 'inbox', permission: 'enquiries', group: 'front', mobile: true },
  { key: 'schedule', href: '/admin/schedule', label: 'Schedule & holidays', icon: 'clock', permission: 'schedule', group: 'front' },
  { key: 'services', href: '/admin/services', label: 'Services & fees', icon: 'stethoscope', permission: 'services', group: 'front' },
  { key: 'payments', href: '/admin/payments', label: 'Payments & invoices', icon: 'wallet', permission: 'payments', group: 'front' },
  { key: 'blog', href: '/admin/content/blog', label: 'Blog', icon: 'book', permission: 'content', group: 'content', mobile: true },
  { key: 'doctor', href: '/admin/content/doctor', label: 'Doctor profile', icon: 'doctor', permission: 'content', group: 'content' },
  { key: 'text', href: '/admin/content/text', label: 'Website text', icon: 'text', permission: 'content', group: 'content' },
  { key: 'pages', href: '/admin/content/pages', label: 'Pages', icon: 'layers', permission: 'content', group: 'content' },
  { key: 'media', href: '/admin/content/media', label: 'Media & gallery', icon: 'images', permission: 'content', group: 'content' },
  { key: 'feedback', href: '/admin/feedback', label: 'Feedback', icon: 'quote', permission: 'feedback', group: 'content', mobile: true },
  { key: 'results', href: '/admin/results', label: 'Before / after', icon: 'images', permission: 'results', group: 'content' },
  { key: 'notifications', href: '/admin/notifications', label: 'Messages log', icon: 'bell', permission: 'notifications', group: 'system' },
  { key: 'settings', href: '/admin/settings', label: 'Settings', icon: 'settings', permission: 'settings', group: 'system' },
]

export const NAV_GROUP_LABELS: Record<AdminNavItem['group'], string> = {
  front: 'Front desk',
  content: 'Website',
  system: 'System',
}
