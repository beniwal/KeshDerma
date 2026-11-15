import { Linking, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { formatDate, formatDateTime, formatINR, formatPhone } from '@keshderma/shared'
import type { PatientDetailResponse } from '@keshderma/contract'
import { useMe } from '@/auth'
import { STAFF, useApi } from '@/queries'
import { Button, Card, Chip, Details, ErrorBox, Loading, Row, Screen, StatusChip, T } from '@/ui'

/** A patient's contact details, visits, and (where the role allows) payments and feedback. */
export default function PatientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const me = useMe()
  const res = useApi<PatientDetailResponse>(`${STAFF}/patients/${id}`)
  if (res.isLoading) return <Loading />
  const d = res.data?.data
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  const p = d.patient

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <View>
        <T variant="title">{p.name}</T>
        <T variant="small">{`${formatPhone(p.phone)}${p.email ? ` · ${p.email}` : ''} · patient since ${formatDate(p.created_at)}`}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Call" variant="light" onPress={() => Linking.openURL(`tel:${p.phone}`)} style={{ flex: 1 }} />
        <Button title="WhatsApp" variant="light" onPress={() => Linking.openURL(`https://wa.me/${p.phone.replace(/\D/g, '')}`)} style={{ flex: 1 }} />
      </View>
      {me.user.role !== 'doctor' ? (
        <Button title="Book an appointment" onPress={() => router.push({ pathname: '/walk-in', params: { name: p.name, phone: p.phone } })} />
      ) : null}

      <Card title="Details" right={d.editable ? <Button title="Edit" variant="ghost" onPress={() => router.push({ pathname: '/patient/edit', params: { id: p.id } })} /> : undefined}>
        <Details items={[['Messages in', p.locale === 'hi' ? 'Hindi' : 'English'], ['Email', p.email], ['Notes', p.notes]]} />
      </Card>

      <Card title={`Visits (${d.visits.length})`} padded={false}>
        {d.visits.length ? (
          d.visits.map((v, i) => (
            <Row
              key={v.id}
              first={i === 0}
              title={formatDateTime(v.start_at)}
              subtitle={`${v.service_name} · ${v.mode === 'video' ? 'Video' : 'In clinic'} · ${v.ref}`}
              right={<StatusChip status={v.status} />}
              onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: v.id } })}
            />
          ))
        ) : (
          <Row first title="No visits yet" />
        )}
      </Card>

      {d.payments.length ? (
        <Card title="Payments" padded={false}>
          {d.payments.map((pay, i) => (
            <Row
              key={pay.id}
              first={i === 0}
              title={formatINR(pay.amount_paise)}
              subtitle={`${pay.purpose} · ${formatDateTime(pay.paid_at ?? pay.created_at)}`}
              right={<StatusChip status={pay.status} />}
              onPress={() => router.push({ pathname: '/payment/[id]', params: { id: pay.id } })}
            />
          ))}
        </Card>
      ) : null}

      {d.feedback.length ? (
        <Card title="Feedback" padded={false}>
          {d.feedback.map((f, i) => (
            <Row key={f.id} first={i === 0} title={f.rating ? `${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}` : 'No rating'} subtitle={f.body ?? undefined} right={<Chip label={f.status} />} />
          ))}
        </Card>
      ) : null}
    </Screen>
  )
}
