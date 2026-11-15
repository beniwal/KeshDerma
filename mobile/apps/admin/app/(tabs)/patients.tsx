import { useState } from 'react'
import { useRouter } from 'expo-router'
import { colors, formatDate, formatDateTime, formatPhone } from '@keshderma/shared'
import type { PageMeta, PatientSummary } from '@keshderma/contract'
import { STAFF, useApi } from '@/queries'
import { Button, Card, Empty, ErrorBox, Input, Loading, Row, Screen, T } from '@/ui'

/** Everyone who has booked. Doctors see only their own patients. */
export default function Patients() {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [pageSize, setPageSize] = useState(30)
  const res = useApi<PatientSummary[], PageMeta>(`${STAFF}/patients`, { q, page_size: pageSize })
  const rows = res.data?.data ?? []
  const total = res.data?.meta?.total ?? 0

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <Input value={q} onChangeText={setQ} placeholder="Search name, phone or email" autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" />
      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} /> : rows.length === 0 ? (
        <Card>
          <Empty title={q ? 'No patients match' : 'No patients yet'} description="Patients are added automatically with their first booking." />
        </Card>
      ) : (
        <Card padded={false}>
          {rows.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              onPress={() => router.push({ pathname: '/patient/[id]', params: { id: p.id } })}
              title={p.name}
              subtitle={
                <>
                  <T variant="small">{`${formatPhone(p.phone)} · ${p.visits} visit${p.visits === 1 ? '' : 's'}${p.last_visit_at ? ` · last ${formatDate(p.last_visit_at)}` : ''}`}</T>
                  {p.next_visit_at ? <T variant="small" style={{ color: colors.green800, fontWeight: '600' }}>{`Next ${formatDateTime(p.next_visit_at)}`}</T> : null}
                </>
              }
            />
          ))}
        </Card>
      )}
      {rows.length < total ? <Button title={`Show more (${total - rows.length} left)`} variant="ghost" onPress={() => setPageSize((n) => Math.min(n + 30, 100))} disabled={pageSize >= 100} /> : null}
    </Screen>
  )
}
