import { useState } from 'react'
import { View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { formatDateTime, relativeDay } from '@keshderma/shared'
import type { AvailabilityResponse, RescheduleAppointmentResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, ErrorBox, Loading, Screen, Switch, T, errorMessage } from '@/ui'
import { SlotPicker } from '@/slots'

/** Pick a new time (staff rules: no lead time, longer horizon). The move creates a new booking. */
export default function Reschedule() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const res = useApi<AvailabilityResponse>(`${STAFF}/availability`, { appointment: id, days: 30 })
  const [start, setStart] = useState<string | null>(null)
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const move = useAction(() => api.post<RescheduleAppointmentResponse>(`${STAFF}/appointments/${id}/reschedule`, { start, notify }), [`${STAFF}/appointments`, `${STAFF}/dashboard`])

  if (res.isLoading) return <Loading />
  if (res.error || !res.data) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>

  return (
    <Screen>
      <T variant="small">{`${res.data.data.service.name} · ${res.data.data.service.duration_min} min`}</T>
      <SlotPicker days={res.data.data.days} selected={start} onSelect={setStart} />
      {start ? (
        <Card>
          <T variant="strong">{`Move to ${relativeDay(start.slice(0, 10)) === 'Today' ? 'today' : formatDateTime(start)}?`}</T>
          <View style={{ marginTop: 6 }}>
            <Switch label="Send the patient a WhatsApp/email update" value={notify} onChange={setNotify} />
          </View>
          {error ? <T variant="error">{error}</T> : null}
          <Button
            title="Confirm new time"
            loading={move.isPending}
            onPress={() =>
              move.mutate(undefined, {
                onSuccess: (r) => router.replace({ pathname: '/appointment/[id]', params: { id: r.data.appointment_id } }),
                onError: (e) => setError(errorMessage(e)),
              })
            }
            style={{ marginTop: 8 }}
          />
        </Card>
      ) : null}
    </Screen>
  )
}
