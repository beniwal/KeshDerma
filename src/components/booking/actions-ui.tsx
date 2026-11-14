'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useFormStatus } from 'react-dom'
import { cn } from '@/components/ui/cn'

/** Re-checks a pending payment a few times (no full reload, works on slow connections). */
export function PendingRefresher({ intervalMs = 3000, maxTries = 20 }: { intervalMs?: number; maxTries?: number }) {
  const router = useRouter()
  const tries = useRef(0)
  useEffect(() => {
    const id = setInterval(() => {
      tries.current += 1
      if (tries.current > maxTries) return clearInterval(id)
      router.refresh()
    }, intervalMs)
    return () => clearInterval(id)
  }, [router, intervalMs, maxTries])
  return null
}

/** Public-site submit button with a pending label (for server-action forms). */
export function PendingButton({
  children,
  pending,
  variant = 'primary',
  className,
  name,
  value,
}: {
  children: ReactNode
  pending: string
  variant?: 'primary' | 'light' | 'danger'
  className?: string
  name?: string
  value?: string
}) {
  const status = useFormStatus()
  const styles = {
    primary: 'bg-green-700 text-white hover:bg-green-800 shadow-soft',
    light: 'border border-line-strong bg-white text-green-900 hover:border-green-700',
    danger: 'border border-danger/40 bg-white text-danger hover:bg-danger-50',
  }[variant]
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={status.pending}
      className={cn('inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[0.95rem] font-semibold transition-colors disabled:opacity-60', styles, className)}
    >
      {status.pending && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />}
      {status.pending ? pending : children}
    </button>
  )
}
