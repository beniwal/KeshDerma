import { useRef, useState } from 'react'
import { Pressable } from 'react-native'
import { APP_VERSION, STAGING_URL, currentServer, setServer, type Server } from '@/api'
import { Button, Card, T } from '@/ui'

/**
 * The app version, which hides the server switch: tap it 7 times to move between the live and
 * staging servers. App Review uses it from the sign-in screen to reach the staging demo account
 * (docs/STORE-SUBMISSION.md). Only shown when the build has a staging URL.
 */
export function VersionAndServer({ beforeSwitch }: { beforeSwitch?: () => Promise<void> }) {
  const taps = useRef(0)
  const [open, setOpen] = useState(false)
  const [server, setShown] = useState<Server>(currentServer())

  async function toggle() {
    const next: Server = server === 'live' ? 'staging' : 'live'
    await beforeSwitch?.()
    await setServer(next)
    setShown(next)
  }

  return (
    <>
      <Pressable
        accessibilityRole="text"
        onPress={() => {
          taps.current += 1
          if (taps.current >= 7) setOpen(true)
        }}
      >
        <T variant="small" style={{ textAlign: 'center' }}>{`KeshDerma Admin ${APP_VERSION}${server === 'staging' ? ' · staging server' : ''}`}</T>
      </Pressable>
      {open && STAGING_URL ? (
        <Card title="Server (for testing)">
          <T variant="small">{server === 'live' ? 'Using the live clinic server.' : 'Using the staging server, which has demo data only.'} Switching signs this phone out.</T>
          <Button title={server === 'live' ? 'Use the staging server' : 'Use the live server'} variant="light" onPress={toggle} style={{ marginTop: 8 }} />
        </Card>
      ) : null}
    </>
  )
}
