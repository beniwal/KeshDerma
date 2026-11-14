import { requireStaff, can } from '@/lib/auth/staff'
import { AdminShell } from '@/components/admin/AdminShell'
import { ADMIN_NAV } from '@/components/admin/nav'
import { signOut } from '../auth-actions'

export default async function ProtectedAdminLayout({ children }: LayoutProps<'/admin'>) {
  const user = await requireStaff()
  const items = ADMIN_NAV.filter((item) => can(user, item.permission))
  return (
    <AdminShell items={items} user={{ fullName: user.fullName, email: user.email, role: user.role }} signOutAction={signOut}>
      {children}
    </AdminShell>
  )
}

export const instant = false
