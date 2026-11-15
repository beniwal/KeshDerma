import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, StyleSheet, View } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { colors } from '@keshderma/shared'
import { Button, T } from './ui'

/**
 * Staff phones hold patient details, so the app locks when it has been in the background for a few
 * minutes and unlocks with Face ID, a fingerprint or the phone's passcode. Phones without any of
 * these set up are not locked (the session still ends after 7 idle days).
 */
const LOCK_AFTER_MS = 3 * 60_000

export function BiometricLock({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const [locked, setLocked] = useState(false)
  const [available, setAvailable] = useState(false)
  const backgroundAt = useRef<number | null>(null)

  useEffect(() => {
    ;(async () => {
      const level = await LocalAuthentication.getEnrolledLevelAsync()
      setAvailable(level !== LocalAuthentication.SecurityLevel.NONE)
    })()
  }, [])

  const unlock = useCallback(async () => {
    const res = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock KeshDerma Admin', cancelLabel: 'Cancel' })
    if (res.success) setLocked(false)
  }, [])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') backgroundAt.current = Date.now()
      if (next === 'active' && backgroundAt.current !== null) {
        const away = Date.now() - backgroundAt.current
        backgroundAt.current = null
        if (available && away >= LOCK_AFTER_MS) {
          setLocked(true)
          void unlock()
        }
      }
    })
    return () => sub.remove()
  }, [available, unlock])

  return (
    <View style={{ flex: 1 }}>
      {children}
      {locked && (
        <View style={styles.overlay} accessibilityViewIsModal>
          <T variant="title" style={{ textAlign: 'center' }}>KeshDerma Admin</T>
          <T variant="small" style={{ textAlign: 'center', marginTop: 6, marginBottom: 24 }}>Locked to protect patient details.</T>
          <Button title="Unlock" onPress={unlock} style={{ alignSelf: 'stretch' }} />
          <Button title="Sign out" variant="ghost" onPress={onSignOut} style={{ marginTop: 8 }} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.ivory, alignItems: 'center', justifyContent: 'center', padding: 32 },
})
