import { useState } from 'react'
import { Linking, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { formatDateTime, formatPhone } from '@keshderma/shared'
import { ENQUIRY_STATUSES, type EnquiryDetailResponse, type EnquiryStatus, type StaffMember } from '@keshderma/contract'
import { api } from '@/api'
import { useMe } from '@/auth'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, Details, ErrorBox, Field, Input, Loading, Notice, Screen, Segmented, StatusChip, T, errorMessage } from '@/ui'

/** One enquiry: call or WhatsApp them, book them in, and record what happened. */
export default function EnquiryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const me = useMe()
  const res = useApi<EnquiryDetailResponse>(`${STAFF}/enquiries/${id}`)
  const d = res.data?.data
  const staff = useApi<StaffMember[]>(d?.can_edit ? `${STAFF}/staff-members` : null)
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)

  if (res.isLoading) return <Loading />
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  const e = d.enquiry

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T variant="title">{e.name}</T>
          <StatusChip status={e.status} />
        </View>
        <T variant="small">{`Received ${formatDateTime(e.created_at)}${e.source_page ? ` from ${e.source_page}` : ''}`}</T>
      </View>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Call" variant="light" onPress={() => Linking.openURL(`tel:${e.phone}`)} style={{ flex: 1 }} />
        <Button
          title="WhatsApp"
          variant="light"
          onPress={() => Linking.openURL(`https://wa.me/${e.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${e.name}, this is KeshDerma Clinic replying to your enquiry.`)}`)}
          style={{ flex: 1 }}
        />
      </View>
      {me.user.role !== 'doctor' && !e.appointment_id ? (
        <Button title="Book an appointment" onPress={() => router.push({ pathname: '/walk-in', params: { name: e.name, phone: e.phone, enquiry: e.id } })} />
      ) : null}

      <Card title="Request">
        <Details
          items={[
            ['Mobile', formatPhone(e.phone)],
            ['Email', e.email],
            ['Concern', e.concern?.replace(/_/g, ' ')],
            ['Call', e.preferred_time?.replace(/_/g, ' ')],
            ['Language', e.locale === 'hi' ? 'Hindi' : 'English'],
            ['Message', e.message],
            ['Patient record', d.patient_id ? <Button key="p" title="Open" variant="ghost" onPress={() => router.push({ pathname: '/patient/[id]', params: { id: d.patient_id! } })} style={{ alignSelf: 'flex-start' }} /> : 'No'],
            ['Booking', e.appointment_id ? <Button key="a" title="Open" variant="ghost" onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: e.appointment_id! } })} style={{ alignSelf: 'flex-start' }} /> : null],
          ]}
        />
      </Card>

      {d.can_edit ? (
        <FollowUp key={e.id} enquiry={e} staff={staff.data?.data ?? []} onNotice={setNotice} />
      ) : e.notes ? (
        <Card title="Notes">
          <T>{e.notes}</T>
        </Card>
      ) : null}
    </Screen>
  )
}

/** Status, assignee and notes, starting from the saved values. */
function FollowUp({
  enquiry,
  staff,
  onNotice,
}: {
  enquiry: EnquiryDetailResponse['enquiry']
  staff: StaffMember[]
  onNotice: (n: { text: string; tone: 'green' | 'danger' }) => void
}) {
  const [form, setForm] = useState<{ status: EnquiryStatus; assigned_to: string; notes: string }>({
    status: enquiry.status,
    assigned_to: enquiry.assigned_to ?? '',
    notes: enquiry.notes ?? '',
  })
  const save = useAction(
    () => api.patch<EnquiryDetailResponse>(`${STAFF}/enquiries/${enquiry.id}`, { status: form.status, assigned_to: form.assigned_to || null, notes: form.notes.trim() || null }),
    [`${STAFF}/enquiries`, `${STAFF}/dashboard`],
  )
  return (
    <Card title="Follow-up">
      <Field label="Status">
        <Segmented value={form.status} onChange={(status) => setForm({ ...form, status })} options={ENQUIRY_STATUSES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} />
      </Field>
      <Field label="Assigned to">
        <Segmented
          value={form.assigned_to}
          onChange={(assigned_to) => setForm({ ...form, assigned_to })}
          options={[{ value: '', label: 'Nobody' }, ...staff.map((m) => ({ value: m.id, label: m.full_name }))]}
        />
      </Field>
      <Field label="Notes">
        <Input value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} multiline maxLength={4000} />
      </Field>
      <Button
        title="Save"
        loading={save.isPending}
        onPress={() => save.mutate(undefined, { onSuccess: () => onNotice({ text: 'Saved.', tone: 'green' }), onError: (err) => onNotice({ text: errorMessage(err), tone: 'danger' }) })}
      />
    </Card>
  )
}
