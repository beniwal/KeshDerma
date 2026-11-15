import { Pressable, StyleSheet, View } from 'react-native'
import { Redirect, useRouter } from 'expo-router'
import { colors, formatDateLong, formatINR, formatTime } from '@keshderma/shared'
import type { DashboardResponse } from '@keshderma/contract'
import { useAuth, useMe } from '@/auth'
import { STAFF, useApi } from '@/queries'
import { Button, Card, Empty, ErrorBox, Loading, Notice, Row, Screen, StatusChip, T } from '@/ui'

function greeting(now = new Date()): string {
  const h = (now.getUTCHours() + 5 + (now.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Today: the day's appointments, takings and what needs attention. */
export default function Today() {
  const { can } = useAuth()
  const me = useMe()
  const router = useRouter()
  const q = useApi<DashboardResponse>(can('dashboard') ? `${STAFF}/dashboard` : null)
  if (!can('dashboard')) return <Redirect href="/more" />
  const d = q.data?.data

  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <View>
        <T variant="title">{`${greeting()}, ${me.user.full_name.split(' ')[0]}`}</T>
        {d ? <T variant="small">{`${formatDateLong(`${d.date}T06:30:00Z`)} · ${d.counts.upcoming} still to come`}</T> : null}
      </View>
      {q.isLoading ? <Loading /> : q.error ? <ErrorBox error={q.error} onRetry={q.refetch} /> : d ? (
        <>
          <View style={styles.stats}>
            <Stat label="Today's bookings" value={String(d.appointments.length)} hint={`${d.counts.arrived} arrived`} />
            {d.money ? <Stat label="Collected today" value={formatINR(d.money.today_paise)} hint={`${formatINR(d.money.month_paise)} this month`} /> : <Stat label="Completed" value={String(d.counts.completed)} />}
            {d.counts.new_enquiries !== null ? (
              <Stat label="New enquiries" value={String(d.counts.new_enquiries)} onPress={() => router.push('/enquiries')} />
            ) : d.counts.pending_feedback !== null ? (
              <Stat label="Feedback waiting" value={String(d.counts.pending_feedback)} onPress={() => router.push('/feedback')} />
            ) : null}
          </View>

          {me.user.role !== 'doctor' && can('appointments') ? <Button title="New walk-in or phone booking" onPress={() => router.push('/walk-in')} /> : null}

          {d.alerts.length ? (
            <View style={{ gap: 8 }}>
              {d.alerts.map((a) => (
                <Notice key={a.kind} text={a.text} tone={a.tone === 'danger' ? 'danger' : 'gold'} />
              ))}
            </View>
          ) : null}

          <Card title="Today's appointments" padded={false}>
            {d.appointments.length === 0 ? (
              <Empty title="No appointments today" description="New online bookings and walk-ins appear here." />
            ) : (
              d.appointments.map((a, i) => (
                <Row
                  key={a.id}
                  first={i === 0}
                  onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: a.id } })}
                  title={`${formatTime(a.start_at)}  ${a.patient_name}`}
                  subtitle={`${a.service_name} · ${a.mode === 'video' ? 'Video' : 'In clinic'} · ${a.payment_mode === 'online' ? 'Prepaid' : 'Pay at clinic'}`}
                  right={<StatusChip status={a.status} arrived={Boolean(a.arrived_at)} />}
                />
              ))
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  )
}

function Stat({ label, value, hint, onPress }: { label: string; value: string; hint?: string; onPress?: () => void }) {
  const body = (
    <View style={styles.stat}>
      <T variant="small">{label}</T>
      <T variant="big">{value}</T>
      {hint ? <T variant="small">{hint}</T> : null}
    </View>
  )
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flexGrow: 1, flexBasis: '45%' }}>
      {body}
    </Pressable>
  ) : (
    <View style={{ flexGrow: 1, flexBasis: '45%' }}>{body}</View>
  )
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { backgroundColor: colors.paper, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 2 },
})
