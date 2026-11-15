import { useState } from 'react'
import { useRouter } from 'expo-router'
import { Button, ErrorBox, Field, Input, Screen } from '@keshderma/ui'
import { useAuth } from '@/auth'
import { errorText, useLang } from '@/lang'

export default function ProfileEdit() {
  const router = useRouter()
  const { me, updateProfile } = useAuth()
  const { s, lang } = useLang()
  const [name, setName] = useState(me?.name ?? '')
  const [email, setEmail] = useState(me?.email ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (name.trim().length < 2) return setError(s.signIn.name)
    setBusy(true)
    setError(null)
    try {
      await updateProfile({ name: name.trim(), email: email.trim() || null })
      router.back()
    } catch (err) {
      setError(errorText(err, s, lang))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <Field label={s.profile.name}>
        <Input value={name} onChangeText={setName} autoCapitalize="words" />
      </Field>
      <Field label={s.signIn.email}>
        <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title={s.common.save} onPress={save} loading={busy} />
    </Screen>
  )
}
