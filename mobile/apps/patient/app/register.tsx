import { useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Button, ErrorBox, Field, Input, Screen, Segmented, T } from '@keshderma/ui'
import { useAuth } from '@/auth'
import { errorText, useLang, type Lang } from '@/lang'

/** Step 3, for new numbers only: name, optional email and the language for messages. */
export default function Register() {
  const { ticket } = useLocalSearchParams<{ ticket: string }>()
  const { register } = useAuth()
  const { s, lang, setLang } = useLang()
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (name.trim().length < 2) return setError(s.signIn.name)
    setBusy(true)
    setError(null)
    try {
      await register(ticket, name.trim(), email.trim() || null)
      router.dismissAll()
    } catch (err) {
      setError(errorText(err, s, lang))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <T>{s.signIn.registerLead}</T>
      <Field label={s.signIn.name}>
        <Input value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" autoComplete="name" autoFocus />
      </Field>
      <Field label={s.signIn.email}>
        <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" textContentType="emailAddress" />
      </Field>
      <Field label={s.signIn.language}>
        <Segmented<Lang> value={lang} onChange={(l) => void setLang(l)} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }]} />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title={s.signIn.createAccount} onPress={submit} loading={busy} />
      <T variant="small">{s.signIn.agree}</T>
    </Screen>
  )
}
