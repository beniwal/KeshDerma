import { useState } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { addDays, formatDate, formatTime, istDate, istToday, relativeDay } from '@keshderma/shared'
import type { AppointmentSummary, PageMeta } from '@keshderma/contract'
import { useMe } from '@/auth'
import { STAFF, useApi } from '@/queries'
import { Button, Card, Empty, ErrorBox, Input, Loading, Row, Screen, Segmented, StatusChip, T } from '@/ui'

type Mode = 'day' | 'upcoming' | 'past' | 'all'

/** The diary: one day at a time, or upcoming / past lists. Doctors see only their own. */
export default function Appointments() {
  const router = useRouter()
  const me = useMe()
  const [mode, setMode] = useState<Mode>('day')
  const [date, setDate] = useState(istToday())
  const [q, setQ] = useState('')
  const [pageSize, setPageSize] = useState(30)
  const query = mode === 'day' ? { date, q, page_size: 100 } : { tab: mode, q, page_size: pageSize }
  const res = useApi<AppointmentSummary[], PageMeta>(`${STAFF}/appointments`, query)
  const rows = res.data?.data ?? []
  const total = res.data?.meta?.total ?? 0

  // Lists that span days get a heading per day.
  const groups: { day: string; items: AppointmentSummary[] }[] = []
  for (const a of rows) {
    const day = istDate(a.start_at)
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] })
    groups.at(-1)!.items.push(a)
  }

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m)
          setPageSize(30)
        }}
        options={[
          { value: 'day', label: 'Day' },
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'past', label: 'Past' },
          { value: 'all', label: 'All' },
        ]}
      />
      {mode === 'day' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Button title="‹" variant="light" onPress={() => setDate(addDays(date, -1))} style={{ width: 48 }} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T variant="heading">{relativeDay(date)}</T>
            {relativeDay(date) !== formatDate(`${date}T06:30:00Z`) ? <T variant="small">{formatDate(`${date}T06:30:00Z`)}</T> : null}
          </View>
          <Button title="›" variant="light" onPress={() => setDate(addDays(date, 1))} style={{ width: 48 }} />
        </View>
      ) : null}
      <Input value={q} onChangeText={setQ} placeholder="Search name, phone or booking ref" autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
      {me.user.role !== 'doctor' ? <Button title="New walk-in or phone booking" variant="light" onPress={() => router.push('/walk-in')} /> : null}

      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} /> : rows.length === 0 ? (
        <Card>
          <Empty title="No appointments" description={q ? 'Nothing matches that search.' : 'Nothing booked here yet.'} />
        </Card>
      ) : (
        groups.map((g) => (
          <Card key={g.day} title={mode === 'day' ? undefined : relativeDay(g.day)} padded={false}>
            {g.items.map((a, i) => (
              <Row
                key={a.id}
                first={i === 0}
                onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: a.id } })}
                title={`${formatTime(a.start_at)}  ${a.patient.name}`}
                subtitle={`${a.service?.name ?? 'Service'} · ${a.mode === 'video' ? 'Video' : 'In clinic'} · ${a.ref}`}
                right={<StatusChip status={a.status} arrived={Boolean(a.arrived_at)} />}
              />
            ))}
          </Card>
        ))
      )}
      {mode !== 'day' && rows.length < total ? <Button title={`Show more (${total - rows.length} left)`} variant="ghost" onPress={() => setPageSize((n) => Math.min(n + 30, 100))} disabled={pageSize >= 100} /> : null}
    </Screen>
  )
}
