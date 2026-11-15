import { useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { ApiRequestError, newIdempotencyKey, rupeesToPaise } from '@keshderma/shared'
import type { PaymentCreatedResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction } from '@/queries'
import { Button, ErrorBox, Field, Input, Screen, Segmented, T, errorMessage } from '@/ui'

/** A Razorpay payment link, sent to the patient on WhatsApp (and email when given). */
export default function PaymentLink() {
  const router = useRouter()
  const [form, setForm] = useState({ name: '', phone: '', email: '', amount: '', purpose: '', ref: '', expiry: '7', locale: 'en' as 'en' | 'hi' })
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const idempotencyKey = useMemo(() => newIdempotencyKey(), [])
  const create = useAction((body: Record<string, unknown>) => api.post<PaymentCreatedResponse>(`${STAFF}/payments/links`, body, { idempotencyKey }), [`${STAFF}/payments`])
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })

  function submit() {
    const paise = rupeesToPaise(form.amount)
    const expiry = Number(form.expiry)
    const errors: Record<string, string> = {}
    if (form.name.trim().length < 2) errors.name = 'Enter the patient name.'
    if (form.phone.trim().length < 6) errors.phone = 'Enter a mobile number.'
    if (paise === null || paise < 100) errors.amount_paise = 'Enter an amount of at least ₹1.'
    if (form.purpose.trim().length < 3) errors.purpose = 'Say what the payment is for.'
    if (form.ref.trim() && !/^[A-Za-z0-9]{8}$/.test(form.ref.trim())) errors.ref = 'Booking refs are 8 characters.'
    if (!Number.isInteger(expiry) || expiry < 1 || expiry > 30) errors.expiry_days = 'Between 1 and 30 days.'
    setFields(errors)
    if (Object.keys(errors).length) return
    setError(null)
    create.mutate(
      {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        amount_paise: paise,
        purpose: form.purpose.trim(),
        ref: form.ref.trim() ? form.ref.trim().toUpperCase() : null,
        expiry_days: expiry,
        locale: form.locale,
      },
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
      <Field label="Patient name" error={fields.name}>
        <Input value={form.name} onChangeText={(name) => set({ name })} autoCapitalize="words" />
      </Field>
      <Field label="Mobile" error={fields.phone}>
        <Input value={form.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" />
      </Field>
      <Field label="Email (optional)" error={fields.email}>
        <Input value={form.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" />
      </Field>
      <Field label="Amount (₹)" error={fields.amount_paise}>
        <Input value={form.amount} onChangeText={(amount) => set({ amount })} keyboardType="decimal-pad" />
      </Field>
      <Field label="For" error={fields.purpose} hint="Shown to the patient, e.g. Hair oil kit, 3-month plan">
        <Input value={form.purpose} onChangeText={(purpose) => set({ purpose })} maxLength={120} />
      </Field>
      <Field label="Booking ref (optional)" error={fields.ref}>
        <Input value={form.ref} onChangeText={(ref) => set({ ref })} autoCapitalize="characters" maxLength={8} />
      </Field>
      <Field label="Valid for (days)" error={fields.expiry_days}>
        <Input value={form.expiry} onChangeText={(expiry) => set({ expiry })} keyboardType="number-pad" maxLength={2} />
      </Field>
      <Field label="Message language">
        <Segmented value={form.locale} onChange={(locale) => set({ locale })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }]} />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title="Create and send link" onPress={submit} loading={create.isPending} />
      <T variant="small">The patient can pay by UPI, card or net banking. The payment shows here once Razorpay confirms it.</T>
    </Screen>
  )
}
