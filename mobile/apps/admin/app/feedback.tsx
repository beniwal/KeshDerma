import { useState } from 'react'
import { View } from 'react-native'
import { formatDateTime } from '@keshderma/shared'
import { TESTIMONIAL_STATUSES, type FeedbackItem, type FeedbackMeta, type MessageResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, Chip, Empty, ErrorBox, Loading, Notice, Screen, Segmented, T, confirm, errorMessage } from '@/ui'

type Status = (typeof TESTIMONIAL_STATUSES)[number]
type Op = 'approve' | 'reject' | 'pending' | 'feature' | 'unfeature' | 'delete'
const LABELS: Record<Status, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }

/** Patient feedback: approve (only with the patient's publish consent), reject, feature on the home page. */
export default function Feedback() {
  const [status, setStatus] = useState<Status>('pending')
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' } | null>(null)
  const res = useApi<FeedbackItem[], FeedbackMeta>(`${STAFF}/feedback`, { status, page_size: 50 })
  const moderate = useAction(({ id, op }: { id: string; op: Op }) => api.post<MessageResponse>(`${STAFF}/feedback/${id}/moderate`, { op }), [`${STAFF}/feedback`, `${STAFF}/dashboard`])
  const rows = res.data?.data ?? []

  async function run(id: string, op: Op) {
    if (op === 'delete' && !(await confirm('Delete this feedback?', 'It is removed for good.', 'Delete', true))) return
    setNotice(null)
    moderate.mutate({ id, op }, { onSuccess: (r) => setNotice({ text: r.data.message, tone: 'green' }), onError: (e) => setNotice({ text: errorMessage(e), tone: 'danger' }) })
  }

  return (
    <Screen refreshing={res.isRefetching} onRefresh={res.refetch}>
      <Segmented<Status> value={status} onChange={setStatus} options={TESTIMONIAL_STATUSES.map((s) => ({ value: s, label: LABELS[s], count: res.data?.meta?.counts[s] }))} />
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      {res.isLoading ? <Loading /> : res.error ? <ErrorBox error={res.error} onRetry={res.refetch} /> : rows.length === 0 ? (
        <Card>
          <Empty title="Nothing here" description={status === 'pending' ? 'New feedback from the website appears here.' : undefined} />
        </Card>
      ) : (
        rows.map((f) => (
          <Card key={f.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <T variant="strong">{`${f.display_name}${f.city ? `, ${f.city}` : ''}`}</T>
                <T variant="small">{`${f.patient_name ?? ''}${f.appointment ? ` · visit ${f.appointment.ref}` : ''} · ${formatDateTime(f.created_at)}`}</T>
              </View>
              {f.rating ? <T variant="strong">{`${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}`}</T> : null}
            </View>
            {f.body ? <T style={{ marginTop: 8 }}>{f.body}</T> : null}
            {f.youtube_id ? <T variant="small" style={{ marginTop: 6 }}>Includes a YouTube video.</T> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {f.publish_consent ? <Chip label="Consent to publish" tone="green" /> : <Chip label="No consent to publish" tone="danger" />}
              {f.featured ? <Chip label="Featured" tone="gold" /> : null}
              {f.is_sample ? <Chip label="Sample" tone="muted" /> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {f.status !== 'approved' && f.publish_consent ? <Button title="Approve" onPress={() => run(f.id, 'approve')} /> : null}
              {f.status !== 'rejected' ? <Button title="Reject" variant="light" onPress={() => run(f.id, 'reject')} /> : null}
              {f.status !== 'pending' ? <Button title="Back to pending" variant="light" onPress={() => run(f.id, 'pending')} /> : null}
              {f.status === 'approved' ? <Button title={f.featured ? 'Unfeature' : 'Feature on home'} variant="light" onPress={() => run(f.id, f.featured ? 'unfeature' : 'feature')} /> : null}
              <Button title="Delete" variant="ghost" onPress={() => run(f.id, 'delete')} />
            </View>
          </Card>
        ))
      )}
      <T variant="small">Testimonials received by WhatsApp or on paper are added on the website.</T>
    </Screen>
  )
}
