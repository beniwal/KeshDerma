import { useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { ApiRequestError, newIdempotencyKey, rupeesToPaise } from '@keshderma/shared'
import type { PaymentCreatedResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction } from '@/queries'
import { Button, ErrorBox, Field, Input, Screen, Segmented, T, errorMessage } from '@/ui'

/** Cash, UPI or card taken at the desk, against a booking reference. Issues the invoice and receipt. */
export default function DeskPayment() {
  const router = useRouter()
  const [ref, setRef] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'cash' | 'upi' | 'card'>('cash')
  const [note, setNote] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const idempotencyKey = useMemo(() => newIdempotencyKey(), [])
  const record = useAction(
    (body: { ref: string; amount_paise: number; method: string; note?: string }) => api.post<PaymentCreatedResponse>(`${STAFF}/payments/desk`, body, { idempotencyKey }),
    [`${STAFF}/payments`, `${STAFF}/dashboard`, `${STAFF}/appointments`],
  )

  function submit() {
    const paise = rupeesToPaise(amount)
    const errors: Record<string, string> = {}
    if (!/^[A-Za-z0-9]{8}$/.test(ref.trim())) errors.ref = 'Booking refs are 8 characters.'
    if (paise === null || paise < 100) errors.amount_paise = 'Enter an amount of at least ₹1, e.g. 500 or 750.50.'
    setFields(errors)
    if (Object.keys(errors).length) return
    setError(null)
    record.mutate(
      { ref: ref.trim().toUpperCase(), amount_paise: paise!, method, note: note.trim() || undefined },
      {
        onSuccess: (r) => router.replace({ pathname: '/payment/[id]', params: { id: r.data.payment_id } }),
        onError: (e) => {
          setError(errorMessage(e))
          if (e instanceof ApiRequestError && e.fields) setFields(e.fields)
        },
      },
    )
  }

  return (
    <Screen>
      <T variant="small">The booking must be confirmed or completed. The patient gets the invoice and receipt.</T>
      <Field label="Booking ref" error={fields.ref}>
        <Input value={ref} onChangeText={setRef} autoCapitalize="characters" maxLength={8} placeholder="e.g. 4EB8932B" />
      </Field>
      <Field label="Amount (₹)" error={fields.amount_paise}>
        <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="500" />
      </Field>
      <Field label="Paid by">
        <Segmented value={method} onChange={setMethod} options={[{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }]} />
      </Field>
      <Field label="Note (optional)">
        <Input value={note} onChangeText={setNote} maxLength={80} />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title="Record payment" onPress={submit} loading={record.isPending} />
    </Screen>
  )
}
