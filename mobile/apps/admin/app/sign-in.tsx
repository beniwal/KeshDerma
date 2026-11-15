import { useEffect, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuth } from '@/auth'
import { VersionAndServer } from '@/server-switch'
import { Button, ErrorBox, Field, Input, Notice, Screen, T } from '@/ui'

export default function SignIn() {
  const { state, signIn } = useAuth()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (state.status === 'mfa') router.push('/mfa')
  }, [state.status, router])

  async function submit() {
    if (!email.trim() || !password) return setError({ message: 'Enter your email and password.' })
    setBusy(true)
    setError(null)
    try {
      await signIn(email.trim().toLowerCase(), password)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']}>
        <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 16 }}>
          <Image source={require('../assets/icon.png')} style={{ width: 72, height: 72, borderRadius: 16 }} accessibilityIgnoresInvertColors />
          <T variant="title" style={{ marginTop: 14 }}>KeshDerma Admin</T>
          <T variant="small">Sign in with your clinic staff account.</T>
        </View>
        {state.status === 'signed_out' && state.notice ? <Notice text={state.notice} tone="gold" /> : null}
        <Field label="Email">
          <Input value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" />
        </Field>
        <Field label="Password">
          <Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
        </Field>
        {error ? <ErrorBox error={error} /> : null}
        <Button title="Sign in" onPress={submit} loading={busy} />
        <T variant="small" style={{ textAlign: 'center', marginTop: 8 }}>Forgot your password? Reset it on the clinic website’s admin sign-in page.</T>
        <View style={{ marginTop: 32 }}>
          <VersionAndServer />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  )
}
