'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { normalizePhone } from '@/lib/phone'
import { failure, str, zodFailure, type ActionState } from '@/lib/admin/action-state'
import { PaymentError } from '@/lib/payments/data'
import { rupeesToPaise } from '@/lib/payments/math'
import { cancelPaymentLinkFor, createPaymentLinkFor, resendPaymentLink } from '@/lib/payments/links'
import { recordDeskPayment } from '@/lib/payments/desk'
import { refundPayment } from '@/lib/payments/refunds'
import { resendPaymentReceipt } from '@/lib/payments/notifications'
import { createInvoiceForPayment } from '@/lib/invoices'
import { isMockMode } from '@/lib/razorpay/config'

const ERRORS: Record<PaymentError['code'], string> = {
  payments_disabled: 'Online payments are not configured (add the Razorpay keys).',
  not_found: 'Not found.',
  not_held: 'This booking is not waiting for payment.',
  not_online: 'This booking is not set to pay online.',
  no_fee: 'This booking has no fee.',
  hold_expired: 'The slot hold has ended.',
  not_refundable: 'Only captured payments can be refunded.',
  refund_exceeds_payment: 'That is more than is left to refund on this payment.',
  provider_error: 'Razorpay rejected the request.',
  no_provider_payment: 'This payment has no Razorpay payment id to refund.',
  already_paid: 'This booking already has a payment recorded.',
  invalid: 'This action is not allowed for this payment.',
}

function errorText(err: unknown): string {
  if (err instanceof PaymentError) {
    const base = ERRORS[err.code]
    return err.message && err.message !== err.code ? `${base} ${err.message}`.trim() : base
  }
  console.error('[admin/payments] action failed', err instanceof Error ? err.message : err)
  return 'Something went wrong. Please try again.'
}

const amountField = z
  .string()
  .transform((v, ctx) => {
    const p = rupeesToPaise(v)
    if (p === null || p < 100) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount of at least ₹1, e.g. 500 or 750.50' })
      return z.NEVER
    }
    return p
  })

// ----------------------------------------------------------------------------- payment links

const linkSchema = z.object({
  name: z.string().trim().min(2, 'Enter the patient name').max(80),
  phone: z.string().transform((v, ctx) => {
    const p = normalizePhone(v)
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid mobile number, e.g. 98765 43210' })
      return z.NEVER
    }
    return p
  }),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  amount: amountField.refine((p) => p <= 50_000_000, 'Payment links are limited to ₹5,00,000'),
  purpose: z.string().trim().min(3, 'Say what the payment is for').max(120),
  ref: z.union([z.literal(''), z.string().trim().regex(/^[A-Za-z0-9]{8}$/, 'Booking refs are 8 characters')]),
  expiry: z.coerce.number().int().min(1).max(30),
  locale: z.enum(['en', 'hi']),
})

export async function createPaymentLinkAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('paymentsEdit')
  const parsed = linkSchema.safeParse({
    name: str(fd, 'name'),
    phone: str(fd, 'phone'),
    email: str(fd, 'email'),
    amount: str(fd, 'amount'),
    purpose: str(fd, 'purpose'),
    ref: str(fd, 'ref'),
    expiry: str(fd, 'expiry') || '7',
    locale: str(fd, 'locale') || 'en',
  })
  if (!parsed.success) return zodFailure(parsed.error)
  let id: string
  try {
    const res = await createPaymentLinkFor(
      {
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email || null,
        amountPaise: parsed.data.amount,
        purpose: parsed.data.purpose,
        appointmentRef: parsed.data.ref ? parsed.data.ref.toUpperCase() : null,
        expiryDays: parsed.data.expiry,
        locale: parsed.data.locale,
      },
      user,
    )
    id = res.paymentId
  } catch (err) {
    return failure(errorText(err))
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`/admin/payments/${id}?notice=link_sent`)
}

const idSchema = z.uuid()

export async function resendLinkAction(fd: FormData): Promise<void> {
  const user = await requireRole('paymentsEdit')
  const id = idSchema.parse(str(fd, 'id'))
  let notice = 'link_resent'
  try {
    await resendPaymentLink(id, user)
  } catch (err) {
    notice = `error:${errorText(err)}`
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`${returnTo(fd, id)}notice=${encodeURIComponent(notice)}`)
}

export async function cancelLinkAction(fd: FormData): Promise<void> {
  const user = await requireRole('paymentsEdit')
  const id = idSchema.parse(str(fd, 'id'))
  let notice = 'link_cancelled'
  try {
    await cancelPaymentLinkFor(id, user)
  } catch (err) {
    notice = `error:${errorText(err)}`
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`${returnTo(fd, id)}notice=${encodeURIComponent(notice)}`)
}

/** "list" returns to the links tab; anything else to the payment's detail page. */
function returnTo(fd: FormData, id: string): string {
  return str(fd, 'return') === 'list' ? '/admin/payments?tab=links&' : `/admin/payments/${id}?`
}

/** Development only: pretend the patient paid a mock payment link (runs the webhook path). */
export async function simulateLinkPaidAction(fd: FormData): Promise<void> {
  const user = await requireRole('paymentsEdit')
  const id = idSchema.parse(str(fd, 'id'))
  if (!isMockMode()) redirect(`/admin/payments/${id}?notice=${encodeURIComponent('error:Simulator is development-only.')}`)
  const { simulatePaymentLinkPaid } = await import('@/lib/payments/mock')
  let notice = 'link_paid'
  try {
    await simulatePaymentLinkPaid(id)
    await audit(user, 'payment_link.simulate_paid', 'payment', id, {})
  } catch (err) {
    notice = `error:${errorText(err)}`
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`/admin/payments/${id}?notice=${encodeURIComponent(notice)}`)
}

// ----------------------------------------------------------------------------- receipts / invoices

export async function resendReceiptAction(fd: FormData): Promise<void> {
  const user = await requireRole('paymentsEdit')
  const id = idSchema.parse(str(fd, 'id'))
  let notice = 'receipt_sent'
  try {
    await createInvoiceForPayment(id)
    const sent = await resendPaymentReceipt(id)
    if (!sent) notice = 'error:No patient contact on this payment.'
    await audit(user, 'invoice.resend', 'payment', id, { after: { sent } })
  } catch (err) {
    notice = `error:${errorText(err)}`
  }
  revalidatePath('/admin/payments', 'layout')
  const back = str(fd, 'return') === 'invoices' ? '/admin/payments?tab=invoices&' : `/admin/payments/${id}?`
  redirect(`${back}notice=${encodeURIComponent(notice)}`)
}

// ----------------------------------------------------------------------------- refunds (owner)

const refundSchema = z.object({
  id: z.uuid(),
  mode: z.enum(['full', 'partial']),
  amount: z.string(),
  reason: z.string().trim().min(3, 'Give a short reason (shown on the credit note)').max(300),
  confirm: z.literal('on', { error: 'Tick to confirm the refund' }),
})

export async function refundAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('refunds')
  const parsed = refundSchema.safeParse({
    id: str(fd, 'id'),
    mode: str(fd, 'mode'),
    amount: str(fd, 'amount'),
    reason: str(fd, 'reason'),
    confirm: str(fd, 'confirm'),
  })
  if (!parsed.success) return zodFailure(parsed.error)
  const { data: payment } = await serviceDb().from('payments').select('*').eq('id', parsed.data.id).maybeSingle()
  if (!payment) return failure('Payment not found.')
  const remaining = payment.amount_paise - payment.refunded_paise
  let amountPaise = remaining
  if (parsed.data.mode === 'partial') {
    const p = rupeesToPaise(parsed.data.amount)
    if (p === null || p < 100) return failure('Enter the refund amount.', { amount: 'Enter an amount of at least ₹1' })
    if (p > remaining) return failure('That is more than is left to refund.', { amount: 'More than the refundable balance' })
    amountPaise = p
  }
  if (amountPaise <= 0) return failure('Nothing left to refund on this payment.')
  try {
    const refund = await refundPayment(payment, { amountPaise }, parsed.data.reason, user)
    if (!refund) return failure('Nothing left to refund on this payment.')
  } catch (err) {
    return failure(errorText(err))
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`/admin/payments/${payment.id}?notice=refunded`)
}

// ----------------------------------------------------------------------------- desk payments

const deskSchema = z.object({
  ref: z.string().trim().regex(/^[A-Za-z0-9]{8}$/, 'Booking refs are 8 characters'),
  amount: amountField,
  method: z.enum(['cash', 'upi', 'card']),
  note: z.string().trim().max(80),
})

export async function recordDeskPaymentAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('paymentsEdit')
  const parsed = deskSchema.safeParse({ ref: str(fd, 'ref'), amount: str(fd, 'amount'), method: str(fd, 'method'), note: str(fd, 'note') })
  if (!parsed.success) return zodFailure(parsed.error)
  let id: string
  try {
    const row = await recordDeskPayment({ ref: parsed.data.ref, amountPaise: parsed.data.amount, method: parsed.data.method, note: parsed.data.note || null }, user)
    id = row.id
  } catch (err) {
    return failure(errorText(err))
  }
  revalidatePath('/admin/payments', 'layout')
  redirect(`/admin/payments/${id}?notice=desk_recorded`)
}
