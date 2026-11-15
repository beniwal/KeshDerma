import { useState } from 'react'
import { View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { formatDateTime, formatINR, formatPhone } from '@keshderma/shared'
import type { InvoiceUrlResponse, MessageResponse, PaymentDetailResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, Details, ErrorBox, Loading, Notice, Row, Screen, StatusChip, T, confirm, errorMessage } from '@/ui'

/** One payment: what it was for, its invoice and refunds, and resending the link or receipt. */
export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const res = useApi<PaymentDetailResponse>(`${STAFF}/payments/${id}`)
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)
  const action = useAction((path: string) => api.post<MessageResponse>(`${STAFF}/payments/${id}/${path}`), [`${STAFF}/payments`])

  async function run(path: 'resend-link' | 'cancel-link' | 'resend-receipt', question?: string) {
    if (question && !(await confirm('Are you sure?', question, 'Yes', true))) return
    setNotice(null)
    action.mutate(path, { onSuccess: (r) => setNotice({ text: r.data.message, tone: 'green' }), onError: (e) => setNotice({ text: errorMessage(e), tone: 'danger' }) })
  }

  async function openDocument(documentId: string) {
    try {
      const r = await api.get<InvoiceUrlResponse>(`${STAFF}/invoices/${documentId}/url`)
      await WebBrowser.openBrowserAsync(r.data.url)
    } catch (e) {
      setNotice({ text: errorMessage(e), tone: 'danger' })
    }
  }

  if (res.isLoading) return <Loading />
  const d = res.data?.data
  if (res.error || !d) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  const p = d.payment

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T variant="title">{formatINR(p.amount_paise)}</T>
          <StatusChip status={p.status} />
        </View>
        <T variant="small">{p.purpose}</T>
      </View>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      <View style={{ gap: 8 }}>
        {d.actions.resend_link ? <Button title="Send the link again" variant="light" onPress={() => run('resend-link')} loading={action.isPending} /> : null}
        {d.actions.cancel_link ? <Button title="Cancel the link" variant="danger" onPress={() => run('cancel-link', 'The patient will no longer be able to pay with this link.')} /> : null}
        {d.actions.resend_receipt ? <Button title="Send the receipt again" variant="light" onPress={() => run('resend-receipt')} loading={action.isPending} /> : null}
      </View>

      <Card title="Payment">
        <Details
          items={[
            ['Status', p.status.replace(/_/g, ' ')],
            ['Method', p.method ?? p.provider],
            ['Created', formatDateTime(p.created_at)],
            ['Paid', p.paid_at ? formatDateTime(p.paid_at) : null],
            ['Refunded', p.refunded_paise ? formatINR(p.refunded_paise) : null],
            ['Link expires', p.is_link && p.link_expires_at ? formatDateTime(p.link_expires_at) : null],
            ['Failure', p.failure_reason],
            ['Receipt', p.receipt_sent ? 'Sent' : null],
            ['Created by', d.created_by_name],
            ['Razorpay', p.razorpay_payment_id ?? p.razorpay_order_id],
          ]}
        />
      </Card>

      {p.patient || p.appointment ? (
        <Card padded={false}>
          {p.patient ? <Row first title={p.patient.name} subtitle={formatPhone(p.patient.phone)} onPress={() => router.push({ pathname: '/patient/[id]', params: { id: p.patient!.id } })} /> : null}
          {p.appointment ? (
            <Row
              first={!p.patient}
              title={`Booking ${p.appointment.ref}`}
              subtitle={formatDateTime(p.appointment.start_at)}
              right={<StatusChip status={p.appointment.status} />}
              onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: p.appointment!.id } })}
            />
          ) : null}
        </Card>
      ) : null}

      {d.documents.length ? (
        <Card title="Invoices" padded={false}>
          {d.documents.map((doc, i) => (
            <Row
              key={doc.id}
              first={i === 0}
              title={doc.number}
              subtitle={`${doc.kind === 'credit_note' ? 'Credit note' : 'Invoice'} · ${formatINR(doc.total_paise)} · ${formatDateTime(doc.issued_at)}`}
              right={<T variant="small">PDF ›</T>}
              onPress={() => openDocument(doc.id)}
            />
          ))}
        </Card>
      ) : null}

      {d.refunds.length ? (
        <Card title="Refunds" padded={false}>
          {d.refunds.map((r, i) => (
            <Row key={r.id} first={i === 0} title={formatINR(r.amount_paise)} subtitle={`${formatDateTime(r.created_at)}${r.reason ? ` · ${r.reason}` : ''}`} right={<StatusChip status={r.status} />} />
          ))}
        </Card>
      ) : null}
      <T variant="small">Refunds are made by the owner on the website.</T>
    </Screen>
  )
}
