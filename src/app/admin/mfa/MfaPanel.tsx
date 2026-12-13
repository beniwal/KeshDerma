'use client'
import { useEffect, useState } from 'react'
import { Field, Input } from '@/components/admin/ui'
import { startMfaEnrollment, verifyMfaCode } from '../auth-actions'

type Enrollment = { qr: string; secret: string }

/**
 * Two-factor (TOTP) enrolment and verification.
 * Enrol: get a new secret, show the QR code, verify the first code.
 * Verify: check the code from the authenticator app (raises the session to aal2).
 */
export function MfaPanel({ mode }: { mode: 'enroll' | 'verify' }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = mode === 'verify' || enrollment !== null

  useEffect(() => {
    if (mode !== 'enroll') return
    let cancelled = false
    startMfaEnrollment()
      .then((res) => {
        if (cancelled) return
        if ('error' in res) setError(res.error)
        else setEnrollment(res)
      })
      .catch(() => {
        if (!cancelled) setError('Two-factor setup could not be started. Reload the page and try again.')
      })
    return () => {
      cancelled = true
    }
  }, [mode])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await verifyMfaCode(code.trim())
    if (!res.ok) {
      setBusy(false)
      setError(res.error)
      return
    }
    // Full navigation so every server component re-reads the upgraded (aal2) session cookie.
    window.location.assign(new URL('/admin', window.location.origin).href)
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {enrollment && (
        <div className="space-y-3 text-center">
          {/* The QR code is an SVG data URL. */}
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
        disabled={busy || !ready || code.length !== 6}
        className="h-11 w-full rounded-full bg-green-700 font-semibold text-white disabled:opacity-60"
      >
        {busy ? 'Checking…' : enrollment ? 'Turn on two-factor' : 'Verify'}
      </button>
    </form>
  )
}
