import { useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { formatINR } from '@keshderma/shared'
import type { AppointmentDetailResponse, CancelAppointmentResponse } from '@keshderma/contract'
import { api } from '@/api'
import { useMe } from '@/auth'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, ErrorBox, Field, Input, Loading, Screen, Switch, T, errorMessage } from '@/ui'

/** Cancel with the policy refund; only the owner can change the percentage. */
export default function Cancel() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const me = useMe()
  const res = useApi<AppointmentDetailResponse>(`${STAFF}/appointments/${id}`)
  const [reason, setReason] = useState('')
  const [percent, setPercent] = useState<string | null>(null)
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const cancel = useAction(
    (body: { reason?: string; refund_percent?: number; notify: boolean }) => api.post<CancelAppointmentResponse>(`${STAFF}/appointments/${id}/cancel`, body),
    [`${STAFF}/appointments`, `${STAFF}/dashboard`, `${STAFF}/payments`],
  )

  if (res.isLoading) return <Loading />
  const d = res.data?.data
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  const net = d.money.net_paid_paise
  const owner = me.user.role === 'owner' && d.actions.set_refund_percent

  function submit() {
    let refund_percent: number | undefined
    if (owner && percent !== null && percent !== '') {
      const n = Number(percent)
      if (!Number.isInteger(n) || n < 0 || n > 100) return setError('Refund must be a whole number from 0 to 100.')
      refund_percent = n
    }
    setError(null)
    cancel.mutate(
      { reason: reason.trim() || undefined, refund_percent, notify },
      {
        onSuccess: () => router.back(),
        onError: (e) => setError(errorMessage(e)),
      },
    )
  }

  return (
    <Screen>
      <T variant="strong">{`${d.patient.name} · ${d.service.name}`}</T>
      <Field label="Reason">
        <Input value={reason} onChangeText={setReason} placeholder="e.g. Doctor unavailable, patient request" maxLength={300} />
      </Field>
      <Card>
        {net > 0 ? (
          owner ? (
            <Field label="Refund %" hint={`Policy now: ${d.money.policy_refund_percent}% (${formatINR(d.money.policy_refund_paise)} of ${formatINR(net)} paid). Use 100 when the clinic cancels.`}>
              <Input value={percent ?? String(d.money.policy_refund_percent)} onChangeText={setPercent} keyboardType="number-pad" maxLength={3} />
            </Field>
          ) : (
            <T>{`Policy refund: ${d.money.policy_refund_percent}% (${formatINR(d.money.policy_refund_paise)} of ${formatINR(net)} paid). Only the owner can change it.`}</T>
          )
        ) : (
          <T>Nothing was paid online, so there is no refund.</T>
        )}
      </Card>
      <Switch label="Tell the patient on WhatsApp/email" value={notify} onChange={setNotify} />
      {error ? <T variant="error">{error}</T> : null}
      <Button title="Cancel appointment" variant="danger" onPress={submit} loading={cancel.isPending} />
    </Screen>
  )
}
