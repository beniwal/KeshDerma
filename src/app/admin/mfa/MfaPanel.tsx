'use client'
import { useEffect, useState } from 'react'
import { browserDb } from '@/lib/supabase/browser'
import { Field, Input } from '@/components/admin/ui'
import { recordMfa } from '../auth-actions'

type Enrollment = { factorId: string; qr: string; secret: string }

/**
 * TOTP enrolment and verification with Supabase Auth MFA.
 * Enrol: create a factor, show the QR code, verify the first code.
 * Verify: challenge the existing factor and verify the code (raises the session to AAL2).
 */
export function MfaPanel({ mode }: { mode: 'enroll' | 'verify' }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const db = browserDb()
    let cancelled = false
    ;(async () => {
      const { data: factors } = await db.auth.mfa.listFactors()
      const verified = factors?.totp?.find((f) => f.status === 'verified')
      if (mode === 'verify' || verified) {
        if (!cancelled) setFactorId(verified?.id ?? null)
        return
      }
      // Remove stale unverified factors from abandoned attempts, then enrol a fresh one.
      for (const f of factors?.all ?? []) {
        if (f.status === 'unverified') await db.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data, error: err } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `KeshDerma ${Date.now()}` })
      if (cancelled) return
      if (err || !data) {
        setError(err?.message ?? 'Could not start enrolment.')
        return
      }
      setEnrollment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
      setFactorId(data.id)
    })()
    return () => {
      cancelled = true
    }
  }, [mode])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId) return
    setBusy(true)
    setError(null)
    const db = browserDb()
    const { data: challenge, error: cErr } = await db.auth.mfa.challenge({ factorId })
    if (cErr || !challenge) {
      setBusy(false)
      setError(cErr?.message ?? 'Could not create a challenge.')
      return
    }
    const { error: vErr } = await db.auth.mfa.verify({ factorId, challengeId: challenge.id, code: code.trim() })
    if (vErr) {
      setBusy(false)
      setError('That code did not match. Check the time on your phone and try again.')
      return
    }
    await recordMfa(enrollment ? 'enrolled' : 'verified')
    // Full navigation so every server component re-reads the upgraded (AAL2) session cookie.
    window.location.assign(new URL('/admin', window.location.origin).href)
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {enrollment && (
        <div className="space-y-3 text-center">
          {/* Supabase returns the QR code as an SVG data URL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrollment.qr} alt="QR code for your authenticator app" className="mx-auto size-44 rounded-xl border border-line p-2" />
          <p className="text-xs text-muted">
            Can&apos;t scan? Enter this key manually:
            <br />
            <code className="mt-1 inline-block rounded bg-cream px-2 py-1 font-mono text-[0.8rem] break-all text-ink">{enrollment.secret}</code>
          </p>
        </div>
      )}
      <Field label="6-digit code" name="code" error={error ?? undefined}>
        <Input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="text-center text-lg tracking-[0.4em]"
          autoFocus
        />
      </Field>
      <button
        type="submit"
        disabled={busy || !factorId || code.length !== 6}
        className="h-11 w-full rounded-full bg-green-700 font-semibold text-white disabled:opacity-60"
      >
        {busy ? 'Checking…' : enrollment ? 'Turn on two-factor' : 'Verify'}
      </button>
    </form>
  )
}
