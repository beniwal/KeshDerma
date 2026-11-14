import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AuthCard } from '@/components/admin/AuthCard'
import { getStaff } from '@/lib/auth/staff'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Sign in' }
export const instant = false

export default async function LoginPage({ searchParams }: PageProps<'/admin/login'>) {
  const { next } = await searchParams
  if (await getStaff()) redirect(typeof next === 'string' ? next : '/admin')
  return (
    <AuthCard title="Sign in" subtitle="For clinic staff only.">
      <LoginForm next={typeof next === 'string' ? next : '/admin'} />
      <p className="mt-6 text-center text-sm">
        <Link href="/admin/forgot-password" className="text-green-800 underline underline-offset-4">
          Forgot password?
        </Link>
      </p>
    </AuthCard>
  )
}
