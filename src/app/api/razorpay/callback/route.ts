import { NextResponse, type NextRequest } from 'next/server'
import { env } from '@/lib/env'
import { isLocale, type Locale } from '@/i18n/config'
import { clientIp, rateLimit } from '@/lib/security/guard'
import { confirmCheckout, confirmPaymentLinkCallback } from '@/lib/payments/checkout'

/**
 * Hosted-page callbacks.
 *  - Checkout (POST from https://api.razorpay.com/v1/checkout/embedded):
 *      ?ref=<booking ref>&locale=en|hi&next=<relative success path>
 *      body: razorpay_payment_id, razorpay_order_id, razorpay_signature  (or error[...] on failure)
 *  - Payment links (GET, callback_method "get"): ?kind=link&locale=…
 *      razorpay_payment_id, razorpay_payment_link_id, razorpay_payment_link_reference_id,
 *      razorpay_payment_link_status, razorpay_signature
 * Signatures are verified server-side before anything is marked paid; then the patient is sent
 * to the confirmation page, or back to the pay page with an error.
 */
const REF_RE = /^[A-Z0-9]{6,12}$/

function localeOf(v: string | null): Locale {
  return isLocale(v) ? v : 'en'
}

function safeNext(next: string | null, locale: Locale): string | null {
  if (!next) return null
  let path = next
  if (/^https?:\/\//i.test(next)) {
    try {
      const u = new URL(next)
      if (u.origin !== new URL(env.siteUrl).origin) return null
      path = `${u.pathname}${u.search}`
    } catch {
      return null
    }
  }
  if (!path.startsWith(`/${locale}/`) || path.startsWith('//') || path.includes('\\')) return null
  return path
}

function go(request: NextRequest, path: string) {
  // 303 so the browser follows a POST callback with a GET.
  return NextResponse.redirect(new URL(path, env.siteUrl || request.nextUrl.origin), 303)
}

async function handle(request: NextRequest, form: URLSearchParams) {
  const q = request.nextUrl.searchParams
  const locale = localeOf(q.get('locale'))
  const field = (k: string) => form.get(k) ?? q.get(k)

  if (!(await rateLimit('razorpay-callback', await clientIp(), 30, 600))) {
    return new NextResponse('Too many requests', { status: 429 })
  }

  if (q.get('kind') === 'link' || field('razorpay_payment_link_id')) {
    const result = await confirmPaymentLinkCallback({
      paymentId: field('razorpay_payment_id') ?? undefined,
      paymentLinkId: field('razorpay_payment_link_id') ?? undefined,
      referenceId: field('razorpay_payment_link_reference_id') ?? '',
      status: field('razorpay_payment_link_status') ?? undefined,
      signature: field('razorpay_signature') ?? undefined,
    })
    return go(request, `/${locale}/pay/thanks?status=${result === 'paid' ? 'paid' : 'failed'}`)
  }

  const refParam = (q.get('ref') ?? '').toUpperCase()
  const ref = REF_RE.test(refParam) ? refParam : null
  const payPage = (error: string) => (ref ? `/${locale}/pay/${ref}?error=${error}` : `/${locale}/pay/thanks?status=failed`)

  const orderId = field('razorpay_order_id')
  const paymentId = field('razorpay_payment_id')
  const signature = field('razorpay_signature')
  if (!orderId || !paymentId || !signature) {
    // Razorpay posts error[code], error[description], … when the payment failed or was cancelled.
    return go(request, payPage(form.get('error[reason]') === 'payment_cancelled' ? 'cancelled' : 'failed'))
  }

  try {
    const res = await confirmCheckout(orderId, paymentId, signature, { defer: true })
    if (!res.ok) return go(request, payPage(res.error === 'failed' ? 'failed' : 'invalid'))
    const bookingRef = res.ref ?? ref
    if (res.outcome === 'conflict' || res.outcome === 'duplicate') {
      return go(request, bookingRef ? `/${locale}/pay/${bookingRef}` : `/${locale}/pay/thanks?status=paid`)
    }
    const next = safeNext(q.get('next'), locale)
    return go(request, next ?? (bookingRef ? `/${locale}/pay/${bookingRef}?paid=1` : `/${locale}/pay/thanks?status=paid`))
  } catch (err) {
    console.error('[razorpay:callback] confirmation failed', err instanceof Error ? err.message : err)
    return go(request, payPage('invalid'))
  }
}

export async function POST(request: NextRequest) {
  const text = await request.text()
  return handle(request, new URLSearchParams(text))
}

export async function GET(request: NextRequest) {
  return handle(request, new URLSearchParams())
}
