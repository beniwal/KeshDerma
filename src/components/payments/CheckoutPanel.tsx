'use client'
import { useEffect, useRef, useState } from 'react'
import { Clock3, ExternalLink, FlaskConical, Loader2, Lock, ShieldCheck } from 'lucide-react'
import type { CheckoutInit } from '@/lib/payments'
import { simulateCheckout, verifyCheckout, type CheckoutActionResult } from '@/lib/payments/actions'
import { formatINR } from '@/lib/format'
import { format } from '@/i18n/translate'
import { SITE_URL } from '@/config/site'
import { Button } from '@/components/ui/Button'
import { cn } from '@/components/ui/cn'
// CheckoutPanel's props are a fixed contract (no labels prop), so it reads its own small namespace.
import enPayments from '@/messages/en/payments.json'
import hiPayments from '@/messages/hi/payments.json'

type Props = {
  locale: 'en' | 'hi'
  appointmentRef: string
  init: CheckoutInit
  patient: { name: string; phone: string; email?: string | null }
  holdExpiresAt: string | null
  successUrl: string
  serviceName: string
}

type RazorpaySuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
type RazorpayFailure = { error?: { description?: string; reason?: string } }
type RazorpayInstance = { open(): void; on(event: 'payment.failed', cb: (r: RazorpayFailure) => void): void }
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance
  }
}

const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js'
let scriptPromise: Promise<void> | null = null

/** Load checkout.js once, only when a payment step is on screen. */
function loadCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.Razorpay) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const el = document.createElement('script')
      el.src = CHECKOUT_JS
      el.async = true
      el.onload = () => (window.Razorpay ? resolve() : reject(new Error('Razorpay missing')))
      el.onerror = () => {
        scriptPromise = null
        el.remove()
        reject(new Error('checkout.js failed to load'))
      }
      document.head.appendChild(el)
    })
  }
  return scriptPromise
}

type Phase = 'idle' | 'open' | 'processing' | 'dismissed' | 'failed' | 'verifyFailed'

function mmss(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function CheckoutPanel({ locale, appointmentRef, init, patient, holdExpiresAt, successUrl, serviceName }: Props) {
  const t = (locale === 'hi' ? hiPayments : enPayments).checkout
  const [phase, setPhase] = useState<Phase>('idle')
  const [reason, setReason] = useState<string | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [script, setScript] = useState<'loading' | 'ready' | 'failed'>(init.mock ? 'ready' : 'loading')
  const lastFailure = useRef<string | null>(null)

  const amount = formatINR(init.amountPaise, locale)
  const payPageUrl = `/${locale}/pay/${encodeURIComponent(appointmentRef)}`
  const callbackUrl = `${SITE_URL}/api/razorpay/callback?ref=${encodeURIComponent(appointmentRef)}&locale=${locale}&next=${encodeURIComponent(successUrl)}`
  const cancelUrl = `${SITE_URL}${payPageUrl}?error=cancelled`

  useEffect(() => {
    if (!holdExpiresAt) return
    const end = Date.parse(holdExpiresAt)
    const tick = () => setRemaining(Math.max(0, end - Date.now()))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 1000)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [holdExpiresAt])

  useEffect(() => {
    if (init.mock) return
    let cancelled = false
    loadCheckoutScript().then(
      () => !cancelled && setScript('ready'),
      () => !cancelled && setScript('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [init.mock])

  const expired = remaining === 0
  const busy = phase === 'open' || phase === 'processing'

  function finish(res: CheckoutActionResult, failedMessage?: string) {
    if (res.ok) {
      window.location.assign(res.next === 'success' ? successUrl : payPageUrl)
      return
    }
    if (res.error === 'failed') {
      setReason(failedMessage ?? res.reason ?? null)
      setPhase('failed')
    } else {
      setPhase('verifyFailed')
    }
  }

  function openCheckout() {
    if (!window.Razorpay || !init.keyId) {
      setScript('failed')
      return
    }
    lastFailure.current = null
    setReason(null)
    setPhase('open')
    const seconds = remaining != null ? Math.floor(remaining / 1000) : null
    const rzp = new window.Razorpay({
      key: init.keyId,
      order_id: init.orderId,
      amount: init.amountPaise,
      currency: init.currency,
      name: 'KeshDerma Clinic',
      description: serviceName,
      image: `${SITE_URL}/brand/emblem-128.png`,
      prefill: { name: patient.name, contact: patient.phone, ...(patient.email ? { email: patient.email } : {}) },
      notes: { ref: appointmentRef },
      theme: { color: '#1e6232' },
      config: {
        display: {
          blocks: {
            upi: { name: t.blockUpi, instruments: [{ method: 'upi' }] },
            other: { name: t.blockOther, instruments: [{ method: 'card' }, { method: 'netbanking' }, { method: 'wallet' }] },
          },
          sequence: ['block.upi', 'block.other'],
          preferences: { show_default_blocks: false },
        },
      },
      retry: { enabled: true },
      ...(seconds && seconds > 60 ? { timeout: seconds } : {}),
      modal: {
        confirm_close: true,
        ondismiss: () => {
          setPhase((p) => (p === 'processing' ? p : lastFailure.current ? 'failed' : 'dismissed'))
          if (lastFailure.current) setReason(lastFailure.current)
        },
      },
      handler: async (resp: RazorpaySuccess) => {
        setPhase('processing')
        try {
          finish(
            await verifyCheckout({
              orderId: resp.razorpay_order_id,
              paymentId: resp.razorpay_payment_id,
              signature: resp.razorpay_signature,
            }),
          )
        } catch {
          setPhase('verifyFailed')
        }
      },
    })
    rzp.on('payment.failed', (r) => {
      lastFailure.current = r.error?.description ?? r.error?.reason ?? null
    })
    rzp.open()
  }

  async function simulate(outcome: 'success' | 'failure') {
    setReason(null)
    setPhase('processing')
    try {
      finish(await simulateCheckout({ orderId: init.orderId, outcome }), outcome === 'failure' ? t.mock.failedMessage : undefined)
    } catch {
      setPhase('verifyFailed')
    }
  }

  const notice =
    phase === 'dismissed' ? t.dismissed : phase === 'failed' ? t.failed : phase === 'verifyFailed' ? t.verifyFailed : null

  return (
    <section
      aria-labelledby="kd-checkout-title"
      className="rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-soft sm:p-7"
      data-testid="checkout-panel"
    >
      <p className="kd-eyebrow text-gold-700">{t.eyebrow}</p>
      <h2 id="kd-checkout-title" className="mt-2 text-[1.9rem] leading-tight font-medium text-green-950">
        {t.title}
      </h2>
      <p className="mt-1 text-sm text-muted">{t.subtitle}</p>

      <dl className="mt-5 divide-y divide-line rounded-2xl border border-line bg-ivory/60 text-[0.95rem]">
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{t.service}</dt>
          <dd className="text-right font-medium text-ink">{serviceName}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{t.ref}</dt>
          <dd className="font-mono text-sm font-semibold tracking-wider text-ink">{appointmentRef}</dd>
        </div>
        <div className="flex items-end justify-between gap-4 px-4 py-3.5">
          <dt className="text-muted">
            {t.amount}
            <span className="block text-xs text-subtle">{t.taxNote}</span>
          </dt>
          <dd className="text-[1.75rem] leading-none font-semibold text-green-900 tabular-nums" data-testid="checkout-amount">
            {amount}
          </dd>
        </div>
      </dl>

      {holdExpiresAt && (
        <div
          className={cn(
            'mt-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm',
            expired ? 'border-danger/25 bg-danger-50 text-danger' : 'border-gold-200 bg-gold-50 text-gold-800',
          )}
          role={expired ? 'alert' : undefined}
        >
          <Clock3 aria-hidden className="mt-0.5 size-[18px] shrink-0" />
          {expired ? (
            <p>
              {t.holdExpired}{' '}
              <a href={payPageUrl} className="font-semibold underline underline-offset-2">
                {t.rebook}
              </a>
            </p>
          ) : (
            <p>
              <span className="font-semibold">
                {t.holdLabel}{' '}
                <span className="tabular-nums" data-testid="hold-countdown" aria-live="off">
                  {remaining == null ? '--:--' : mmss(remaining)}
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-gold-800/80">{t.holdHint}</span>
            </p>
          )}
        </div>
      )}

      {notice && (
        <div role="alert" className="mt-4 rounded-2xl border border-danger/25 bg-danger-50 px-4 py-3 text-sm text-danger" data-testid="checkout-notice">
          <p>{notice}</p>
          {phase === 'failed' && reason && <p className="mt-1 text-xs opacity-90">{format(t.failedReason, { reason })}</p>}
        </div>
      )}

      {phase === 'processing' && (
        <p className="mt-4 flex items-center gap-2 text-sm font-medium text-green-800" aria-live="polite">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          {t.processing}
        </p>
      )}

      {init.mock ? (
        <div className="mt-5 rounded-2xl border-2 border-dashed border-gold-400 bg-gold-50/60 p-4" data-testid="mock-simulator">
          <p className="flex items-center gap-2 text-sm font-semibold text-gold-800">
            <FlaskConical aria-hidden className="size-4" />
            {t.mock.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-gold-800/90">{t.mock.note}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Button onClick={() => simulate('success')} disabled={busy} className="w-full">
              {t.mock.success}
            </Button>
            <Button onClick={() => simulate('failure')} disabled={busy} variant="light" className="w-full">
              {t.mock.failure}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Button
            size="lg"
            className="mt-5 w-full"
            onClick={openCheckout}
            disabled={busy || expired || script !== 'ready'}
            icon={script === 'loading' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Lock aria-hidden className="size-4" />}
            data-testid="pay-button"
          >
            {script === 'loading' ? t.loading : notice ? t.retry : format(t.pay, { amount })}
          </Button>
          {script === 'failed' && <p className="mt-2 text-sm text-danger">{t.scriptFailed}</p>}
        </>
      )}

      <p className="mt-3 text-center text-xs text-muted">{t.methods}</p>
      <p className="mt-1 flex items-start justify-center gap-1.5 text-center text-xs text-muted">
        <ShieldCheck aria-hidden className="mt-px size-3.5 shrink-0 text-green-700" />
        {t.secure}
      </p>

      {!init.mock && init.keyId && (
        // Plain HTML form: works before JavaScript loads and on very slow connections.
        <form method="POST" action="https://api.razorpay.com/v1/checkout/embedded" className="mt-5 border-t border-line pt-4 text-center">
          <input type="hidden" name="key_id" value={init.keyId} />
          <input type="hidden" name="order_id" value={init.orderId} />
          <input type="hidden" name="amount" value={init.amountPaise} />
          <input type="hidden" name="currency" value={init.currency} />
          <input type="hidden" name="name" value="KeshDerma Clinic" />
          <input type="hidden" name="description" value={serviceName} />
          <input type="hidden" name="image" value={`${SITE_URL}/brand/emblem-128.png`} />
          <input type="hidden" name="prefill[name]" value={patient.name} />
          <input type="hidden" name="prefill[contact]" value={patient.phone} />
          {patient.email && <input type="hidden" name="prefill[email]" value={patient.email} />}
          <input type="hidden" name="notes[ref]" value={appointmentRef} />
          <input type="hidden" name="callback_url" value={callbackUrl} />
          <input type="hidden" name="cancel_url" value={cancelUrl} />
          <button
            type="submit"
            disabled={busy || expired}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-800 underline-offset-4 hover:underline disabled:opacity-50"
          >
            {t.hosted}
            <ExternalLink aria-hidden className="size-3.5" />
          </button>
          <p className="mt-1 text-xs text-subtle">{t.hostedHint}</p>
        </form>
      )}
    </section>
  )
}

export default CheckoutPanel
