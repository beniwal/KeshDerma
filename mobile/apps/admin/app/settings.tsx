import { useState } from 'react'
import { formatDateTime } from '@keshderma/shared'
import { STAFF_PUSH_KINDS, type PushTokenResponse, type StaffDevicesResponse } from '@keshderma/contract'
import { api } from '@/api'
import { useAuth, useMe } from '@/auth'
import { registerForPush } from '@/push'
import { STAFF, useAction, useApi } from '@/queries'
import { VersionAndServer } from '@/server-switch'
import { Button, Card, ErrorBox, Loading, Notice, Row, Screen, Switch, T, confirm, errorMessage } from '@/ui'

const KIND_LABELS: Record<(typeof STAFF_PUSH_KINDS)[number], string> = {
  booking: 'Bookings, cancellations and moves',
  payment: 'Payments received',
  payment_issue: 'Payment problems',
  enquiry: 'New call-back requests',
  feedback: 'Low ratings',
}

/** Alerts on this phone, the phones signed in as you, and (hidden) the server switch. */
export default function Settings() {
  const me = useMe()
  const { can, signOut } = useAuth()
  const devices = useApi<StaffDevicesResponse>(`${STAFF}/devices`)
  const [prefs, setPrefs] = useState<Record<string, boolean>>(me.session.push_prefs)
  const [enabled, setEnabled] = useState(me.session.push_enabled)
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'danger' | 'gold' } | null>(null)
  const signOutDevice = useAction((id: string) => api.del<{ revoked: boolean }>(`${STAFF}/devices/${id}`), [`${STAFF}/devices`])

  // Which alerts this role can get at all (the server checks again when sending).
  const kinds = STAFF_PUSH_KINDS.filter((k) => (k === 'booking' ? can('appointments') : k === 'payment' ? can('payments') : k === 'payment_issue' ? can('paymentsEdit') : k === 'enquiry' ? can('enquiries') : can('feedback')))

  async function savePush(next: { enabled?: boolean; prefs?: Record<string, boolean> }) {
    setNotice(null)
    try {
      if (next.enabled) {
        const ok = await registerForPush()
        if (!ok) return setNotice({ text: 'Alerts are off for this app in the phone settings, or this build has no push setup yet.', tone: 'gold' })
      }
      // The token itself is sent by registerForPush; this keeps it and changes only the switches.
      const res = await api.put<PushTokenResponse>(`${STAFF}/push-token`, { enabled: next.enabled, prefs: next.prefs })
      setEnabled(res.data.push_enabled)
      setPrefs(res.data.prefs)
    } catch (err) {
      setNotice({ text: errorMessage(err), tone: 'danger' })
    }
  }

  return (
    <Screen refreshing={devices.isRefetching} onRefresh={devices.refetch}>
      {notice ? <Notice text={notice.text} tone={notice.tone} /> : null}
      <Card title="Alerts on this phone">
        <Switch label="Clinic alerts" value={enabled} onChange={(v) => savePush({ enabled: v })} />
        {enabled
          ? kinds.map((k) => <Switch key={k} label={KIND_LABELS[k]} value={prefs[k] !== false} onChange={(v) => savePush({ prefs: { [k]: v } })} />)
          : null}
      </Card>

      <Card title="Phones signed in as you" padded={false}>
        {devices.isLoading ? <Loading /> : devices.error ? <ErrorBox error={devices.error} onRetry={devices.refetch} /> : (
          (devices.data?.data.devices ?? []).map((d, i) => (
            <Row
              key={d.id}
              first={i === 0}
              title={`${d.device_name ?? 'Phone'}${d.current ? ' (this phone)' : ''}`}
              subtitle={`${d.platform === 'ios' ? 'iPhone' : d.platform === 'android' ? 'Android' : 'Other'}${d.app_version ? ` · app ${d.app_version}` : ''} · last used ${formatDateTime(d.last_used_at)}`}
              right={
                d.current ? undefined : (
                  <Button
                    title="Sign out"
                    variant="ghost"
                    onPress={async () => (await confirm('Sign out that phone?', 'It will need your password to get back in.', 'Sign out', true)) && signOutDevice.mutate(d.id)}
                  />
                )
              }
            />
          ))
        )}
      </Card>
      <T variant="small">The owner can sign out any staff phone on the website (Settings → Staff).</T>

      <Button title="Sign out of this phone" variant="danger" onPress={async () => (await confirm('Sign out?', 'This phone will stop getting clinic alerts.', 'Sign out', true)) && signOut()} />

      <VersionAndServer beforeSwitch={signOut} />
    </Screen>
  )
}
