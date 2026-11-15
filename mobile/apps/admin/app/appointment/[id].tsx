import { useState } from 'react'
import { Linking, Share, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { formatDateTime, formatINR, formatPhone, formatTime } from '@keshderma/shared'
import type { AppointmentDetailResponse, MessageResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, Chip, Details, ErrorBox, Field, Input, Loading, Notice, Row, Screen, StatusChip, T, confirm, errorMessage } from '@/ui'

type Op = 'confirm' | 'arrived' | 'completed' | 'no_show' | 'resend'

export default function AppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const res = useApi<AppointmentDetailResponse>(`${STAFF}/appointments/${id}`)
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)
  const refresh = [`${STAFF}/appointments`, `${STAFF}/dashboard`, `${STAFF}/patients`]
  const op = useAction((body: { op: Op; request_feedback?: boolean }) => api.post<MessageResponse>(`${STAFF}/appointments/${id}/status`, body), refresh)

  const d = res.data?.data

  async function run(body: { op: Op; request_feedback?: boolean }, question?: string) {
    if (question && !(await confirm('Are you sure?', question))) return
    setNotice(null)
    op.mutate(body, {
      onSuccess: (r) => setNotice({ text: r.data.message, tone: 'green' }),
      onError: (e) => setNotice({ text: errorMessage(e), tone: 'danger' }),
    })
  }

  if (res.isLoading) return <Loading />
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  const a = d.appointment
  const actions = d.actions

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T variant="title">{d.patient.name}</T>
          <StatusChip status={a.status} arrived={Boolean(a.arrived_at)} />
        </View>
        <T variant="small">{`${d.service.name} · ${formatDateTime(a.start_at)} · Ref ${a.ref}`}</T>
      </View>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}

      <View style={{ gap: 8 }}>
        {actions.confirm ? <Button title="Confirm (pay at clinic)" onPress={() => run({ op: 'confirm' })} loading={op.isPending} /> : null}
        {actions.arrived ? <Button title="Mark arrived" onPress={() => run({ op: 'arrived' })} loading={op.isPending} /> : null}
        {actions.completed ? <Button title="Mark completed" variant="light" onPress={() => run({ op: 'completed' })} loading={op.isPending} /> : null}
        {actions.no_show ? <Button title="No-show" variant="light" onPress={() => run({ op: 'no_show' }, 'Mark this patient as a no-show?')} /> : null}
        {actions.resend ? <Button title="Resend confirmation" variant="light" onPress={() => run({ op: 'resend' })} /> : null}
        {actions.reschedule ? <Button title="Move to another time" variant="light" onPress={() => router.push({ pathname: '/appointment/reschedule', params: { id: a.id } })} /> : null}
        {actions.cancel ? <Button title="Cancel appointment" variant="danger" onPress={() => router.push({ pathname: '/appointment/cancel', params: { id: a.id } })} /> : null}
        {a.moved_to ? <Button title={`Open the new booking (${a.moved_to.ref})`} variant="ghost" onPress={() => router.replace({ pathname: '/appointment/[id]', params: { id: a.moved_to!.id } })} /> : null}
      </View>

      <Card title="Appointment">
        <Details
          items={[
            ['When', `${formatDateTime(a.start_at)} – ${formatTime(a.end_at)}`],
            ['Service', `${d.service.name} (${d.service.duration_min} min)`],
            ['Consultation', a.mode === 'video' ? 'Video' : 'In clinic'],
            ['Doctor', d.doctor.name],
            ['Payment', `${a.fee_paise > 0 ? formatINR(a.fee_paise) : 'Free'} · ${a.payment_mode === 'online' ? 'prepaid online' : 'at clinic'}`],
            ['Paid', d.money.paid_paise ? `${formatINR(d.money.net_paid_paise)}${d.money.refunded_paise ? ` (refunded ${formatINR(d.money.refunded_paise)})` : ''}` : null],
            ['Concern', a.concern],
            ['Cancelled', a.status === 'cancelled' ? `${a.cancelled_at ? formatDateTime(a.cancelled_at) : ''} by ${a.cancelled_by ?? '—'}${a.cancel_reason ? ` · ${a.cancel_reason}` : ''}` : null],
            ['Messages in', a.locale === 'hi' ? 'Hindi' : 'English'],
            ['Booked', formatDateTime(a.created_at)],
          ]}
        />
      </Card>

      <Card title="Patient" right={<Button title="Profile" variant="ghost" onPress={() => router.push({ pathname: '/patient/[id]', params: { id: d.patient.id } })} />}>
        <T variant="strong">{d.patient.name}</T>
        <T variant="small">{formatPhone(d.patient.phone)}{d.patient.email ? ` · ${d.patient.email}` : ''}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Button title="Call" variant="light" onPress={() => Linking.openURL(`tel:${d.patient.phone}`)} style={{ flex: 1 }} />
          <Button title="WhatsApp" variant="light" onPress={() => Linking.openURL(`https://wa.me/${d.patient.phone.replace(/\D/g, '')}`)} style={{ flex: 1 }} />
        </View>
        {d.patient_link ? <Button title="Share the patient's reschedule/cancel link" variant="ghost" onPress={() => Share.share({ message: d.patient_link! })} style={{ marginTop: 6 }} /> : null}
      </Card>

      <NotesCard key={a.id} id={a.id} initial={a.internal_notes ?? ''} onNotice={setNotice} />

      {d.history.length ? (
        <Card title="Visit history" padded={false}>
          {d.history.map((h, i) => (
            <Row key={h.id} first={i === 0} title={`${formatDateTime(h.start_at)}`} subtitle={h.service_name} right={<StatusChip status={h.status} />} onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: h.id } })} />
          ))}
        </Card>
      ) : null}

      <Card title="Payments" padded={false}>
        {d.payments.length ? (
          d.payments.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              title={formatINR(p.amount_paise)}
              subtitle={`${p.method ?? p.provider} · ${formatDateTime(p.paid_at ?? p.created_at)}${p.refunded_paise ? ` · refunded ${formatINR(p.refunded_paise)}` : ''}`}
              right={<StatusChip status={p.status} />}
              onPress={() => router.push({ pathname: '/payment/[id]', params: { id: p.id } })}
            />
          ))
        ) : (
          <Row first title={a.payment_mode === 'online' ? 'No payment recorded yet' : 'To be paid at the clinic'} />
        )}
      </Card>

      {d.messages.length ? (
        <Card title="Messages" padded={false}>
          {d.messages.map((m, i) => (
            <Row key={m.id} first={i === 0} title={m.template.replace(/_/g, ' ')} subtitle={`${formatDateTime(m.created_at)}${m.error ? ` · ${m.error}` : ''}`} right={<Chip label={m.status} tone={m.status === 'failed' ? 'danger' : 'muted'} />} />
          ))}
        </Card>
      ) : null}
    </Screen>
  )
}

/** Internal notes, starting from the saved text (keyed by appointment, so it resets on another one). */
function NotesCard({ id, initial, onNotice }: { id: string; initial: string; onNotice: (n: { text: string; tone: 'green' | 'danger' }) => void }) {
  const [notes, setNotes] = useState(initial)
  const save = useAction((internal_notes: string) => api.put<MessageResponse>(`${STAFF}/appointments/${id}/notes`, { internal_notes }), [`${STAFF}/appointments/${id}`])
  return (
    <Card title="Internal notes">
      <Field label="Visible to staff only">
        <Input value={notes} onChangeText={setNotes} multiline maxLength={4000} />
      </Field>
      <Button
        title="Save notes"
        variant="light"
        loading={save.isPending}
        onPress={() => save.mutate(notes, { onSuccess: () => onNotice({ text: 'Notes saved.', tone: 'green' }), onError: (e) => onNotice({ text: errorMessage(e), tone: 'danger' }) })}
      />
    </Card>
  )
}
