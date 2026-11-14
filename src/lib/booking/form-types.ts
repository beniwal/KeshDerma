/** Shared (server + client) shapes for the public booking forms. */

export type BookingErrorCode =
  | 'slotTaken'
  | 'rateLimited'
  | 'captcha'
  | 'invalid'
  | 'generic'
  | 'serviceUnavailable'
  | 'notFound'
  | 'cutoff'

export type BookingFieldError = 'name' | 'phone' | 'email' | 'consent' | 'payment'

export type BookingFormState = {
  error?: BookingErrorCode
  fieldErrors?: Partial<Record<BookingFieldError, BookingFieldError>>
  values?: { name?: string; phone?: string; email?: string; concern?: string; payment?: string; consent?: boolean }
  at?: number
}

export type ManageFormState = {
  ok?: boolean
  error?: BookingErrorCode
  message?: string
  at?: number
}
