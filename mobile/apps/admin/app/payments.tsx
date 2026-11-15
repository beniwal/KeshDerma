import { useState } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { formatCalendarDate, formatDateTime, formatINR, formatPhone } from '@keshderma/shared'
import type { PageMeta, PaymentSummary, PaymentTotalsResponse } from '@keshderma/contract'
import { useAuth } from '@/auth'
import { STAFF, useApi } from '@/queries'
import { Button, Card, Details, Empty, ErrorBox, Input, Loading, Row, Screen, Segmented, StatusChip, T } from '@/ui'

type Tab = 'payments' | 'links' | 'totals'

/** Payments, payment links and daily takings. Doctors see payments for their own appointments. */
export default function Payments() {
  const router = useRouter()
  const { can } = useAuth()
  const [tab, setTab] = useState<Tab>('payments')
  const [q, setQ] = useState('')

  return (
    <Screen>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'payments', label: 'Payments' }, { value: 'links', label: 'Payment links' }, { value: 'totals', label: 'Daily totals' }]} />
      {can('paymentsEdit') ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Desk payment" variant="light" onPress={() => router.push('/desk-payment')} style={{ flex: 1 }} />
          <Button title="Payment link" variant="light" onPress={() => router.push('/payment-link')} style={{ flex: 1 }} />
        </View>
      ) : null}
      {tab === 'totals' ? (
        <Totals />
      ) : (
        <>
          <Input value={q} onChangeText={setQ} placeholder="Booking ref, phone, name or Razorpay id" autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
          <PaymentList links={tab === 'links'} q={q} />
        </>
      )}
    </Screen>
  )
}

function PaymentList({ links, q }: { links: boolean; q: string }) {
  const router = useRouter()
  const res = useApi<PaymentSummary[], PageMeta>(`${STAFF}/payments`, { links, q, page_size: 50 })
  const rows = res.data?.data ?? []
  if (res.isLoading) return <Loading />
  if (res.error) return <ErrorBox error={res.error} onRetry={res.refetch} />
  if (!rows.length) return <Card><Empty title={links ? 'No payment links yet' : 'No payments yet'} /></Card>
  return (
    <Card padded={false}>
      {rows.map((p, i) => (
        <Row
          key={p.id}
          first={i === 0}
          onPress={() => router.push({ pathname: '/payment/[id]', params: { id: p.id } })}
          title={`${formatINR(p.amount_paise)}  ${p.patient?.name ?? ''}`}
          subtitle={`${p.purpose} · ${formatDateTime(p.paid_at ?? p.created_at)}${p.patient ? ` · ${formatPhone(p.patient.phone)}` : ''}${p.appointment ? ` · ${p.appointment.ref}` : ''}`}
          right={<StatusChip status={p.status} />}
        />
      ))}
    </Card>
  )
}

function Totals() {
  const res = useApi<PaymentTotalsResponse>(`${STAFF}/payments/totals`)
  if (res.isLoading) return <Loading />
  if (res.error || !res.data) return <ErrorBox error={res.error} onRetry={res.refetch} />
  const days = [...res.data.data.days].reverse()
  const sum = days.reduce((a, d) => ({ gross: a.gross + d.gross_paise, refunds: a.refunds + d.refunds_paise, net: a.net + d.net_paise, count: a.count + d.count }), { gross: 0, refunds: 0, net: 0, count: 0 })
  return (
    <>
      <Card title="Last 14 days">
        <Details items={[['Payments', String(sum.count)], ['Collected', formatINR(sum.gross)], ['Refunded', formatINR(sum.refunds)], ['Net', formatINR(sum.net)]]} />
      </Card>
      <Card padded={false}>
        {days.map((d, i) => (
          <Row
            key={d.date}
            first={i === 0}
            title={formatCalendarDate(d.date)}
            subtitle={`${d.count} payment${d.count === 1 ? '' : 's'}${d.refunds_paise ? ` · refunds ${formatINR(d.refunds_paise)}` : ''}`}
            right={<T variant="strong">{formatINR(d.net_paise)}</T>}
          />
        ))}
      </Card>
    </>
  )
}
