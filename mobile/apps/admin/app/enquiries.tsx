import { useState } from 'react'
import { useRouter } from 'expo-router'
import { formatDateTime, formatPhone } from '@keshderma/shared'
import type { EnquiriesMeta, EnquiryStatus, EnquirySummary } from '@keshderma/contract'
import { STAFF, useApi } from '@/queries'
import { Card, Empty, ErrorBox, Input, Loading, Row, Screen, Segmented, StatusChip } from '@/ui'

type Tab = EnquiryStatus | 'all'
const LABELS: Record<Tab, string> = { new: 'New', contacted: 'Contacted', booked: 'Booked', closed: 'Closed', all: 'All' }

/** Call-back requests and website messages. */
export default function Enquiries() {
  const router = useRouter()
  const [status, setStatus] = useState<Tab>('new')
  const [q, setQ] = useState('')
  const res = useApi<EnquirySummary[], EnquiriesMeta>(`${STAFF}/enquiries`, { status, q, page_size: 50 })
  const rows = res.data?.data ?? []
  const counts = res.data?.meta?.counts

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <Segmented<Tab> value={status} onChange={setStatus} options={(Object.keys(LABELS) as Tab[]).map((t) => ({ value: t, label: LABELS[t], count: t !== 'all' ? counts?.[t] : undefined }))} />
      <Input value={q} onChangeText={setQ} placeholder="Search name or phone" autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} /> : rows.length === 0 ? (
        <Card>
          <Empty title="No enquiries here" description="New requests from the website's call-back form appear under New." />
        </Card>
      ) : (
        <Card padded={false}>
          {rows.map((e, i) => (
            <Row
              key={e.id}
              first={i === 0}
              onPress={() => router.push({ pathname: '/enquiry/[id]', params: { id: e.id } })}
              title={e.name}
              subtitle={`${formatPhone(e.phone)} · ${formatDateTime(e.created_at)}${e.concern ? ` · ${e.concern.replace(/_/g, ' ')}` : ''}${e.assigned_to_name ? ` · ${e.assigned_to_name}` : ''}`}
              right={<StatusChip status={e.status} />}
            />
          ))}
        </Card>
      )}
    </Screen>
  )
}
