import { useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Button, ErrorBox, Field, Input, Screen, T } from '@keshderma/ui'
import { useAuth } from '@/auth'
import { errorText, useLang } from '@/lang'

/** Step 2: the 6-digit code from the SMS (iOS and Android offer to fill it in). */
export default function Code() {
  const { phone } = useLocalSearchParams<{ phone: string }>()
  const { verifyCode, requestCode } = useAuth()
  const { s, lang } = useLang()
  const router = useRouter()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wait, setWait] = useState(30)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  async function submit(value = code) {
    if (!/^\d{6}$/.test(value)) return
    setBusy(true)
    setError(null)
    try {
      const res = await verifyCode(phone, value)
      if (res) router.replace({ pathname: '/register', params: { ticket: res.ticket } })
      else router.dismissAll()
    } catch (err) {
      setError(errorText(err, s, lang))
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <T>{s.signIn.codeLead(phone)}</T>
      <Field label={s.signIn.code}>
        <Input
          value={code}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 6)
            setCode(digits)
            if (digits.length === 6) void submit(digits)
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          autoFocus
          style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center' }}
        />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title={s.signIn.verify} onPress={() => submit()} loading={busy} disabled={code.length !== 6} />
      <Button
        title={wait > 0 ? s.signIn.resendIn(wait) : s.signIn.resend}
        variant="ghost"
        disabled={wait > 0}
        onPress={async () => {
          setError(null)
          try {
            await requestCode(phone)
            setWait(30)
          } catch (err) {
            setError(errorText(err, s, lang))
          }
        }}
      />
      <Button title={s.signIn.changeNumber} variant="ghost" onPress={() => router.back()} />
    </Screen>
  )
}
