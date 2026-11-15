import { useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ApiRequestError, formatDateTime } from '@keshderma/shared'
import { Button, Card, ErrorBox, Loading, Screen, T } from '@keshderma/ui'
import type { PatientRescheduleResponse, PublicAvailabilityResponse } from '@keshderma/contract'
import { api } from '@/api'
import { errorText, useLang } from '@/lang'
import { useAction, useApi } from '@/queries'
import { Slots } from '@/slots'

const LIST = '/api/v1/patient/appointments'

/** Pick a new time. Any payment moves with the booking. */
export default function Reschedule() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { s, lang } = useLang()
  const res = useApi<PublicAvailabilityResponse>(`${LIST}/${id}/availability`, { locale: lang, days: 21 })
  const [start, setStart] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const move = useAction(() => api.post<PatientRescheduleResponse>(`${LIST}/${id}/reschedule`, { start }), [LIST])

  if (res.isLoading) return <Loading />
  if (res.error || !res.data) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /></Screen>

  return (
    <Screen>
      <T variant="small">{res.data.data.service.name}</T>
      <Slots days={res.data.data.days} selected={start} onSelect={setStart} />
      <T variant="small">{s.common.tz}</T>
      {start ? (
        <Card>
          <T variant="strong">{s.appt.confirmMove(formatDateTime(start, undefined, lang))}</T>
          {error ? <T variant="error">{error}</T> : null}
          <Button
            title={s.appt.confirmMoveButton}
            loading={move.isPending}
            style={{ marginTop: 10 }}
            onPress={() =>
              move.mutate(undefined, {
                onSuccess: (r) => {
                  router.dismissAll()
                  router.push({ pathname: '/appointment/[id]', params: { id: r.data.appointment_id } })
                },
                onError: (e) => {
                  setError(errorText(e, s, lang))
                  if (e instanceof ApiRequestError && e.code === 'slot_taken') {
                    setStart(null)
                    void res.refetch()
                  }
                },
              })
            }
          />
        </Card>
      ) : null}
    </Screen>
  )
}
