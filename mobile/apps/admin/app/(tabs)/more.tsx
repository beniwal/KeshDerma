import { useRouter, type Href } from 'expo-router'
import { useAuth, useMe } from '@/auth'
import { APP_VERSION } from '@/api'
import { Button, Card, Row, Screen, T, confirm } from '@/ui'

/** Everything that isn't a tab, shown only to roles that may open it. */
export default function More() {
  const router = useRouter()
  const { can, signOut } = useAuth()
  const me = useMe()
  const items: { title: string; subtitle: string; href: Href; show: boolean }[] = [
    { title: 'Enquiries', subtitle: 'Call-back requests and website messages', href: '/enquiries', show: can('enquiries') },
    { title: 'Payments', subtitle: 'Payments, links, desk payments and daily totals', href: '/payments', show: can('payments') },
    { title: 'Feedback', subtitle: 'Approve or reject patient feedback', href: '/feedback', show: can('feedback') },
    { title: 'Messages log', subtitle: 'Every WhatsApp, email and alert sent', href: '/messages', show: can('notifications') },
    { title: 'Settings', subtitle: 'Signed-in phones and alerts', href: '/settings', show: true },
  ]
  return (
    <Screen>
      <Card>
        <T variant="strong">{me.user.full_name}</T>
        <T variant="small">{`${me.user.email} · ${me.user.role[0].toUpperCase()}${me.user.role.slice(1)}`}</T>
      </Card>
      <Card padded={false}>
        {items
          .filter((i) => i.show)
          .map((i, n) => (
            <Row key={i.title} first={n === 0} title={i.title} subtitle={i.subtitle} onPress={() => router.push(i.href)} right={<T variant="small">›</T>} />
          ))}
      </Card>
      <T variant="small">Blog posts, pages, photos, before/after cases and clinic settings are managed on the website.</T>
      <Button title="Sign out" variant="danger" onPress={async () => (await confirm('Sign out?', 'This phone will stop getting clinic alerts.', 'Sign out', true)) && signOut()} />
      <T variant="small" style={{ textAlign: 'center' }}>{`KeshDerma Admin ${APP_VERSION}`}</T>
    </Screen>
  )
}
