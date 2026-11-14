/** The subset of Razorpay API entities this app reads. Amounts are in paise. */

export type RazorpayNotes = Record<string, string>

export type RazorpayOrder = {
  id: string
  entity: 'order'
  amount: number
  amount_paid: number
  amount_due: number
  currency: string
  receipt: string | null
  status: 'created' | 'attempted' | 'paid'
  attempts: number
  notes: RazorpayNotes | []
  created_at: number
}

export type RazorpayPayment = {
  id: string
  entity: 'payment'
  amount: number
  currency: string
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed'
  order_id: string | null
  invoice_id?: string | null
  method: string | null
  captured?: boolean
  description?: string | null
  email?: string | null
  contact?: string | null
  notes?: RazorpayNotes | []
  vpa?: string | null
  bank?: string | null
  wallet?: string | null
  error_code?: string | null
  error_description?: string | null
  error_reason?: string | null
  error_source?: string | null
  error_step?: string | null
  amount_refunded?: number
  created_at: number
}

export type RazorpayRefund = {
  id: string
  entity: 'refund'
  amount: number
  currency: string
  payment_id: string
  notes?: RazorpayNotes | []
  receipt?: string | null
  status: 'pending' | 'processed' | 'failed'
  speed_requested?: string
  speed_processed?: string | null
  created_at: number
}

export type RazorpayPaymentLink = {
  id: string
  entity?: 'payment_link'
  amount: number
  amount_paid: number
  currency: string
  description: string | null
  reference_id: string | null
  short_url: string
  status: 'created' | 'partially_paid' | 'expired' | 'cancelled' | 'paid'
  expire_by: number | null
  customer?: { name?: string | null; contact?: string | null; email?: string | null }
  notes?: RazorpayNotes | []
  created_at: number
}

export type RazorpayWebhookEvent = {
  entity: 'event'
  account_id?: string
  event: string
  contains?: string[]
  payload: {
    payment?: { entity: RazorpayPayment }
    order?: { entity: RazorpayOrder }
    refund?: { entity: RazorpayRefund }
    payment_link?: { entity: RazorpayPaymentLink }
  }
  created_at: number
}

/** Razorpay sends notes as {} or, when empty, sometimes as []. */
export function notesOf(notes: RazorpayNotes | [] | undefined | null): RazorpayNotes {
  return notes && !Array.isArray(notes) ? notes : {}
}
