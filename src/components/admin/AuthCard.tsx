import type { ReactNode } from 'react'
import { Emblem, Wordmark } from '@/components/ui/brand'

/** Centered card used by sign-in, two-factor and password screens. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-ivory to-cream px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <Emblem size={52} priority />
          <div className="flex flex-col">
            <Wordmark />
            <span className="mt-1 text-xs font-semibold tracking-[0.3em] text-gold-700 uppercase">Admin</span>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-white p-7 shadow-soft md:p-8">
          <h1 className="text-xl font-semibold text-green-950">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  )
}
