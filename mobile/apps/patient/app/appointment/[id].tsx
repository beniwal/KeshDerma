import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { formatDateTime, formatINR, formatTime } from '@keshderma/shared'
import { Button, Card, Details, ErrorBox, Loading, Notice, Row, Screen, StatusChip, T, confirm } from '@keshderma/ui'
import type { ClinicInfo, PatientAppointmentDetail, PatientCancelResponse } from '@keshderma/contract'
import { api } from '@/api'
import { errorText, useLang } from '@/lang'
import { useAction, useApi } from '@/queries'

const LIST = '/api/v1/patient/appointments'

/** One appointment: pay, change the time, cancel, add to the calendar, receipts. */
export default function AppointmentScreen() {
  const { id, paying } = useLocalSearchParams<{ id: string; paying?: string }>()
  const router = useRouter()
  const { s, lang } = useLang()
  const res = useApi<PatientAppointmentDetail>(`${LIST}/${id}`)
  const clinic = useApi<ClinicInfo>('/api/v1/public/clinic', { locale: lang }, { open: true })
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)
  // After the payment page closes, the confirmation can take a few seconds to arrive.
  const [checking, setChecking] = useState(paying === '1')
  const cancel = useAction(() => api.post<PatientCancelResponse>(`${LIST}/${id}/cancel`, {}), [LIST])
  const payAtClinic = useAction(() => api.post<{ status: string }>(`${LIST}/${id}/pay-at-clinic`), [LIST])

  useEffect(() => {
    if (!checking) return
    const tick = setInterval(() => void res.refetch(), 3000)
    const stop = setTimeout(() => setChecking(false), 30_000)
    return () => {
      clearInterval(tick)
      clearTimeout(stop)
    }
  }, [checking, res])

  if (res.isLoading) return <Loading />
  const d = res.data?.data
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /></Screen>
  const a = d.appointment
  const live = a.status === 'confirmed' || a.status === 'held'
  const paid = d.money.paid_paise - d.money.refunded_paise
  const paymentLine = !a.fee_paise
    ? s.common.free
    : paid > 0
      ? s.appt.paidOnline(formatINR(d.money.paid_paise))
      : a.payment_mode === 'at_clinic'
        ? s.appt.payDue(formatINR(a.fee_paise))
        : s.appt.payPending(formatINR(a.fee_paise))

  async function pay() {
    if (!d?.pay_url) return
    await WebBrowser.openBrowserAsync(d.pay_url)
    setChecking(true)
    void res.refetch()
  }

  async function doCancel() {
    const refund = paid > 0 ? (d!.policy.refund_percent_now >= 100 ? s.appt.refundFull : s.appt.refundPartial(d!.policy.refund_percent_now)) : ''
    if (!(await confirm(s.appt.cancelTitle, refund, s.appt.cancelYes, true, s.common.cancel))) return
    cancel.mutate(undefined, {
      onSuccess: (r) => setNotice({ text: r.data.refunded_paise > 0 ? `${s.appt.cancelled} ${s.appt.refundStarted(formatINR(r.data.refunded_paise))}` : s.appt.cancelled, tone: 'green' }),
      onError: (e) => setNotice({ text: errorText(e, s, lang), tone: 'danger' }),
    })
  }

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T variant="title">{a.service_name}</T>
          <StatusChip status={a.status} label={s.status[a.status]} />
        </View>
        <T variant="strong">{formatDateTime(a.start_at, undefined, lang)}</T>
      </View>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      {checking && a.status === 'held' ? <Notice text={s.appt.paymentCheck} tone="gold" /> : null}

      {a.status === 'held' && a.hold_expires_at ? (
        <Card>
          <T>{s.appt.heldUntil(formatTime(a.hold_expires_at))}</T>
          <View style={{ gap: 8, marginTop: 12 }}>
            {d.actions.pay ? <Button title={s.appt.payNow} onPress={pay} /> : null}
            {d.actions.pay_at_clinic ? (
              <Button
                title={s.appt.payAtClinicInstead}
                variant="light"
                loading={payAtClinic.isPending}
                onPress={() => payAtClinic.mutate(undefined, { onError: (e) => setNotice({ text: errorText(e, s, lang), tone: 'danger' }) })}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      <Card>
        <Details
          items={[
            [s.appt.when, `${formatDateTime(a.start_at, undefined, lang)} – ${formatTime(a.end_at)}`],
            [s.appt.doctor, a.doctor_name],
            [s.appt.consultation, a.mode === 'video' ? s.appt.video : s.appt.inClinic],
            [s.appt.payment, paymentLine],
            [s.appt.ref, a.ref],
          ]}
        />
        {a.mode === 'video' && live ? <T variant="small" style={{ marginTop: 8 }}>{s.appt.videoNote}</T> : null}
      </Card>

      {live ? (
        <View style={{ gap: 8 }}>
          {d.calendar_url ? <Button title={s.appt.calendar} variant="light" onPress={() => Linking.openURL(d.calendar_url!)} /> : null}
          {d.actions.reschedule ? (
            <Button title={s.appt.reschedule} variant="light" onPress={() => router.push({ pathname: '/appointment/reschedule', params: { id: a.id } })} />
          ) : (
            <T variant="small">{s.appt.rescheduleClosed(d.policy.reschedule_cutoff_hours)}</T>
          )}
          {d.actions.cancel ? <Button title={s.appt.cancel} variant="danger" onPress={doCancel} loading={cancel.isPending} /> : <T variant="small">{s.appt.cancelClosed(d.policy.cancel_cutoff_hours)}</T>}
        </View>
      ) : null}

      {d.documents.length ? (
        <Card title={s.appt.receipts} padded={false}>
          {d.documents.map((doc, i) => (
            <Row
              key={doc.id}
              first={i === 0}
              title={`${doc.kind === 'credit_note' ? s.appt.creditNote : s.appt.invoice} ${doc.number}`}
              subtitle={formatINR(doc.total_paise)}
              right={<T variant="small">PDF ›</T>}
              onPress={() => WebBrowser.openBrowserAsync(doc.url)}
            />
          ))}
        </Card>
      ) : null}

      {clinic.data ? <Button title={s.appt.callClinic} variant="ghost" onPress={() => Linking.openURL(`tel:${clinic.data!.data.phone}`)} /> : null}
    </Screen>
  )
}
