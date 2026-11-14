import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthCard } from '@/components/admin/AuthCard'
import { getStaff, needsMfa } from '@/lib/auth/staff'
import { MfaPanel } from './MfaPanel'

export const metadata: Metadata = { title: 'Two-factor sign-in' }
export const instant = false

export default async function MfaPage({ searchParams }: PageProps<'/admin/mfa'>) {
  const user = await getStaff()
  if (!user) redirect('/admin/login')
  const { enroll } = await searchParams
  const mode = await needsMfa(user)
  const wantsEnroll = enroll === '1'
  if (!mode && !wantsEnroll) redirect('/admin')

  return (
    <AuthCard
      title={mode === 'verify' ? 'Enter your code' : 'Set up two-factor sign-in'}
      subtitle={
        mode === 'verify'
          ? 'Open your authenticator app and enter the 6-digit code for KeshDerma.'
          : 'Owner accounts need an authenticator app (Google Authenticator, Microsoft Authenticator or 1Password).'
      }
    >
      <MfaPanel mode={mode === 'verify' ? 'verify' : 'enroll'} />
    </AuthCard>
  )
}
