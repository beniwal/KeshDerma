import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useAuth } from '@/auth'
import { Button, Card, ErrorBox, Field, Input, Screen, T } from '@/ui'

/** The code step of sign-in; first-time owners set up their authenticator app here. */
export default function Mfa() {
  const { state, verifyCode, startEnrollment, cancelMfa } = useAuth()
  const enroll = state.status === 'mfa' && state.enroll
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!enroll || setup) return
    startEnrollment().then(setSetup).catch(setError)
  }, [enroll, setup, startEnrollment])

  async function submit() {
    if (!/^\d{6}$/.test(code)) return setError({ message: 'Enter the 6-digit code from your authenticator app.' })
    setBusy(true)
    setError(null)
    try {
      await verifyCode(code)
    } catch (err) {
      setError(err)
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      {enroll ? (
        <Card title="Set up two-factor sign-in">
          <T>The clinic owner’s account needs an authenticator app (Google Authenticator, Microsoft Authenticator or 1Password).</T>
          {setup ? (
            <View style={{ gap: 10, marginTop: 12 }}>
              <Button title="Open in authenticator app" onPress={() => Linking.openURL(setup.otpauth_uri)} />
              <T variant="small">Or add it by hand with this key:</T>
              <T variant="strong" style={{ letterSpacing: 1 }} >{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</T>
              <Button title="Copy key" variant="light" onPress={() => Clipboard.setStringAsync(setup.secret)} />
            </View>
          ) : null}
        </Card>
      ) : (
        <T>Enter the 6-digit code from your authenticator app.</T>
      )}
      <Field label="Code">
        <Input value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus={!enroll} onSubmitEditing={submit} />
      </Field>
      {error ? <ErrorBox error={error} /> : null}
      <Button title="Verify" onPress={submit} loading={busy} />
      <Button title="Back" variant="ghost" onPress={cancelMfa} />
    </Screen>
  )
}
