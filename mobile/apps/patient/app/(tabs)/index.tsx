import { Image, Linking, View } from 'react-native'
import { useRouter } from 'expo-router'
import { formatDateTime, formatINR } from '@keshderma/shared'
import { Button, Card, ErrorBox, Loading, Row, Screen, StatusChip, T } from '@keshderma/ui'
import type { ClinicInfo, PatientAppointmentSummary, PublicService } from '@keshderma/contract'
import { useAuth } from '@/auth'
import { useLang } from '@/lang'
import { useApi } from '@/queries'

/** Home: the next appointment, booking, and how to reach the clinic. Works without signing in. */
export default function Home() {
  const router = useRouter()
  const { me } = useAuth()
  const { s, lang } = useLang()
  const clinic = useApi<ClinicInfo>('/api/v1/public/clinic', { locale: lang }, { open: true })
  const services = useApi<PublicService[]>('/api/v1/public/services', { locale: lang }, { open: true })
  const mine = useApi<PatientAppointmentSummary[]>(me ? '/api/v1/patient/appointments' : null)
  const now = mine.dataUpdatedAt
  const next = (mine.data?.data ?? [])
    .filter((a) => (a.status === 'confirmed' || a.status === 'held') && Date.parse(a.end_at) > now)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))[0]
  const c = clinic.data?.data
  const book = (service?: string) => router.push(me ? { pathname: '/book', params: service ? { service } : {} } : '/sign-in')

  return (
    <Screen edges={['top']} refreshing={clinic.isRefetching} onRefresh={() => void Promise.all([clinic.refetch(), services.refetch(), mine.refetch()])}>
      <View style={{ alignItems: 'center', marginTop: 8, gap: 6 }}>
        <Image source={require('../../assets/icon.png')} style={{ width: 64, height: 64, borderRadius: 14 }} accessibilityIgnoresInvertColors />
        <T variant="title">{me ? s.home.helloName(me.name) : s.home.hello}</T>
        <T variant="small" style={{ textAlign: 'center' }}>{s.home.tagline}</T>
      </View>

      {next ? (
        <Card title={s.home.next}>
          <Row
            first
            title={formatDateTime(next.start_at, undefined, lang)}
            subtitle={`${next.service_name} · ${next.mode === 'video' ? s.appt.video : s.appt.inClinic}`}
            right={<StatusChip status={next.status} label={s.status[next.status]} />}
            onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: next.id } })}
          />
        </Card>
      ) : null}

      <Button title={s.home.book} onPress={() => book()} />

      {clinic.isLoading ? <Loading /> : clinic.error ? <ErrorBox error={clinic.error} onRetry={clinic.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /> : c ? (
        <Card title={c.name}>
          {/* Online only: the address reads "Online video consultations" and there are no directions. */}
          <T variant="small">{c.address}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title={s.home.call} variant="light" onPress={() => Linking.openURL(`tel:${c.phone}`)} style={{ flex: 1 }} />
            <Button title={s.home.whatsapp} variant="light" onPress={() => Linking.openURL(`https://wa.me/${c.whatsapp.replace(/\D/g, '')}`)} style={{ flex: 1 }} />
          </View>
          {c.online_only ? null : <Button title={s.home.directions} variant="ghost" onPress={() => Linking.openURL(c.map_url)} style={{ marginTop: 4 }} />}
          <T variant="label" style={{ marginTop: 8 }}>{s.home.hours}</T>
          {c.hours.map((h) => (
            <View key={h.days} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}>
              <T variant="small">{h.days}</T>
              <T variant="small">{h.open && h.close ? `${h.open} – ${h.close}` : s.home.closed}</T>
            </View>
          ))}
        </Card>
      ) : null}

      {services.data?.data.length ? (
        <Card title={s.home.services} padded={false}>
          {services.data.data.map((svc, i) => (
            <Row
              key={svc.slug}
              first={i === 0}
              title={svc.name}
              subtitle={`${s.common.minutes(svc.duration_min)} · ${svc.fee_paise ? formatINR(svc.fee_paise) : s.common.free}`}
              right={<T variant="small">›</T>}
              onPress={() => book(svc.slug)}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  )
}
