import { useState } from 'react'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { useRouter } from 'expo-router'
import { Button, ErrorBox, Field, Input, Screen, T } from '@keshderma/ui'
import { useAuth } from '@/auth'
import { errorText, useLang } from '@/lang'

/** Step 1: the mobile number. */
export default function SignIn() {
  const { requestCode } = useAuth()
  const { s, lang } = useLang()
  const router = useRouter()
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) return setError(s.signIn.phoneHint)
    setBusy(true)
    setError(null)
    try {
      await requestCode(phone)
      router.push({ pathname: '/code', params: { phone } })
    } catch (err) {
      setError(errorText(err, s, lang))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <T>{s.signIn.lead}</T>
        <Field label={s.signIn.phone} hint={s.signIn.phoneHint}>
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" autoFocus placeholder="98765 43210" onSubmitEditing={submit} />
        </Field>
        {error ? <ErrorBox error={{ message: error }} /> : null}
        <Button title={s.signIn.sendCode} onPress={submit} loading={busy} />
        <T variant="small">{s.signIn.agree}</T>
      </Screen>
    </KeyboardAvoidingView>
  )
}
