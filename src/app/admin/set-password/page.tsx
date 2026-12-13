import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthCard } from '@/components/admin/AuthCard'
import { peekAuthLink } from '@/lib/auth/links'
import { SetPasswordForm } from './SetPasswordForm'

export const metadata: Metadata = { title: 'Choose a password' }
export const instant = false

/** Reached from an invitation or password reset email: /admin/set-password?token=… */
export default async function SetPasswordPage({ searchParams }: PageProps<'/admin/set-password'>) {
  const { token } = await searchParams
  const value = typeof token === 'string' ? token : ''
  const link = await peekAuthLink(value)
  if (!link) {
    return (
      <AuthCard title="This link has expired" subtitle="Invitation links work for 72 hours and reset links for one hour, and each works once.">
        <p className="text-sm text-muted">
          Ask the clinic owner to send a new invitation, or{' '}
          <Link href="/admin/forgot-password" className="font-semibold text-green-700 underline">
            request a new reset link
          </Link>
          .
        </p>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Choose a password" subtitle="At least 10 characters, with a letter and a number.">
      <SetPasswordForm token={value} />
    </AuthCard>
  )
}
