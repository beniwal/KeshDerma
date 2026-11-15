import { useState } from 'react'
import { View } from 'react-native'
import { formatDateTime } from '@keshderma/shared'
import type { MessageResponse, NotificationItem, NotificationsMeta } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, Chip, Empty, ErrorBox, Input, Loading, Notice, Screen, Segmented, StatusChip, T, errorMessage } from '@/ui'

type Channel = '' | 'whatsapp' | 'email' | 'push'
const CHANNELS: Record<Exclude<Channel, ''>, string> = { whatsapp: 'WhatsApp', email: 'Email', push: 'App' }

/** Every WhatsApp, email and app alert sent. Failed WhatsApp messages can be sent again (not by doctors). */
export default function Messages() {
  const [channel, setChannel] = useState<Channel>('')
  const [failedOnly, setFailedOnly] = useState<'all' | 'failed'>('all')
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)
  const res = useApi<NotificationItem[], NotificationsMeta>(`${STAFF}/notifications`, { channel: channel || undefined, status: failedOnly === 'failed' ? 'failed' : undefined, q, page_size: 60 })
  const retry = useAction((id: string) => api.post<MessageResponse>(`${STAFF}/notifications/${id}/retry`), [`${STAFF}/notifications`, `${STAFF}/dashboard`])
  const rows = res.data?.data ?? []
  const meta = res.data?.meta

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <Segmented<Channel> value={channel} onChange={setChannel} options={[{ value: '', label: 'All' }, ...(Object.keys(CHANNELS) as Exclude<Channel, ''>[]).map((c) => ({ value: c, label: CHANNELS[c] }))]} />
      <Segmented value={failedOnly} onChange={setFailedOnly} options={[{ value: 'all', label: 'Any status' }, { value: 'failed', label: 'Failed', count: meta?.failed_this_week }]} />
      <Input value={q} onChangeText={setQ} placeholder="Phone or email" autoCapitalize="none" clearButtonMode="while-editing" />
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} /> : rows.length === 0 ? (
        <Card>
          <Empty title="No messages" />
        </Card>
      ) : (
        rows.map((m) => (
          <Card key={m.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Chip label={CHANNELS[m.channel as Exclude<Channel, ''>] ?? m.channel} tone={m.channel === 'whatsapp' ? 'green' : m.channel === 'push' ? 'gold' : 'blue'} />
              <T variant="strong" style={{ flex: 1 }} numberOfLines={1}>{m.template.replace(/_/g, ' ')}</T>
              <StatusChip status={m.status} />
            </View>
            <T variant="small" style={{ marginTop: 6 }}>{`${m.recipient} · ${formatDateTime(m.created_at)}${m.attempts > 1 ? ` · ${m.attempts} attempts` : ''}`}</T>
            {m.error ? <T variant="error">{m.error}</T> : null}
            {meta?.can_retry && m.channel === 'whatsapp' && m.status === 'failed' ? (
              <Button
                title="Send again"
                variant="light"
                loading={retry.isPending && retry.variables === m.id}
                onPress={() => retry.mutate(m.id, { onSuccess: (r) => setNotice({ text: r.data.message, tone: 'green' }), onError: (e) => setNotice({ text: errorMessage(e), tone: 'danger' }) })}
                style={{ marginTop: 10, alignSelf: 'flex-start' }}
              />
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  )
}
