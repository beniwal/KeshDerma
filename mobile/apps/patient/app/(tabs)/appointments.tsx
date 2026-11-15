import { useRouter } from 'expo-router'
import { formatDateTime } from '@keshderma/shared'
import { Button, Card, Empty, ErrorBox, Loading, Row, Screen, StatusChip, T } from '@keshderma/ui'
import type { PatientAppointmentSummary } from '@keshderma/contract'
import { useAuth } from '@/auth'
import { useLang } from '@/lang'
import { useApi } from '@/queries'

export default function Appointments() {
  const router = useRouter()
  const { me } = useAuth()
  const { s, lang } = useLang()
  const res = useApi<PatientAppointmentSummary[]>(me ? '/api/v1/patient/appointments' : null)

  if (!me) {
    return (
      <Screen>
        <T>{s.signIn.prompt}</T>
        <Button title={s.profile.signIn} onPress={() => router.push('/sign-in')} />
      </Screen>
    )
  }
  const rows = res.data?.data ?? []
  // Upcoming vs past as of when the list was loaded (pull to refresh updates it).
  const now = res.dataUpdatedAt
  const upcoming = rows.filter((a) => (a.status === 'confirmed' || a.status === 'held') && Date.parse(a.end_at) > now).sort((a, b) => a.start_at.localeCompare(b.start_at))
  const past = rows.filter((a) => !upcoming.includes(a))
  const item = (a: PatientAppointmentSummary, i: number) => (
    <Row
      key={a.id}
      first={i === 0}
      title={formatDateTime(a.start_at, undefined, lang)}
      subtitle={`${a.service_name} · ${a.mode === 'video' ? s.appt.video : s.appt.inClinic}`}
      right={<StatusChip status={a.status} label={s.status[a.status]} />}
      onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: a.id } })}
    />
  )

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /> : rows.length === 0 ? (
        <Card>
          <Empty title={s.list.none} description={s.list.noneLead} />
          <Button title={s.home.book} onPress={() => router.push('/book')} />
        </Card>
      ) : (
        <>
          {upcoming.length ? <Card title={s.list.upcoming} padded={false}>{upcoming.map(item)}</Card> : null}
          <Button title={s.home.book} variant={upcoming.length ? 'light' : 'primary'} onPress={() => router.push('/book')} />
          {past.length ? <Card title={s.list.past} padded={false}>{past.map(item)}</Card> : null}
        </>
      )}
    </Screen>
  )
}
